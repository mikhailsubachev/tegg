# QA review: types on the phone (D-3615)

Reviewed by the `qa-reviewer` agent on commit `6c55169` (2027-01-01). No path was found that loses note data in a vault without every note.

| Finding | Result |
| --- | --- |
| M1: a later job's status took the phone's only `Undo` away | Fixed: the covered result shows again (`fr_typ_04_ac16_a_later_result_does_not_take_an_undo_away`) |
| M2: an `Undo` that left out changed notes, or failed, said nothing | Fixed (`fr_typ_04_ac16_an_undo_says_which_notes_it_left`; the failed case has no test) |
| M3: hiding the app didn't commit the focused settings field | Fixed (`fr_typ_01_ac52_hiding_the_app_commits_the_field`); the folder field is left out on purpose |
| AC-23 tested only the core's half | Fixed (`ar_03_ac23_the_shell_checks_first`) |
| An orphaned doc comment in `ac_android_types.rs` | Removed: an interrupted Undo of a type job can be resolved with either switch (contract §1) |
| An option's colours opened as a menu, not a sheet | Fixed (options sheet) |
| `No book has a value` where notes may be missing | Fixed (`No book on this phone has a value`) |
| The banner of an interrupted Undo of a type job spoke of a rename | Fixed on the phone; no test |
| A refused write after Back is silent; `New type` closed while it is being created; `Undo`/`Show` without `data-command` | Left: the same on the Mac |
| An interrupted Undo of a type delete has no banner | Left: known limit |

Not checked: a real phone or emulator, and the push gate (it runs on the owner's Mac).
