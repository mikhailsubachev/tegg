# Acceptance criteria: managing types on the phone (D-3615)

The phone creates, edits and deletes types as the Mac does (owner, 2027-01-01). The rules for names, keys, properties, options, jobs and dialogs are the Mac's: types.md, type-moves.md, cards.md, note-header.md. These criteria say where the phone offers them, how they look there, and where the phone must refuse. Contract: `docs/contracts/android-types.md`.

Words used below:

- **Complete vault:** `sync_state` answers `route: builtIn` and `canRename: true` (built-in Google Drive sync, first run finished), as for D-3601. **Other vault:** everything else on the phone: shared storage that another app syncs, a first run that hasn't finished, and the time before `sync_state` has answered.
- **Multi-note change:** a change of `Folder in the vault`, the `Review workflow` switch, deleting a property that has values, and deleting a type.
- **The Mac line:** `Do this on the Mac. This phone may not have every note.`

Every test runs on synthetic vaults (D-62). Levels are test-strategy.md's; L5p runs in `phone-webkit` and `phone-chromium`.

**Not on the phone:** the `Views` section (views are edited on the Mac, D-2006), the `Templates` section (nothing in it can be used yet), starter types, changing the type of an existing note, tag renames, tidy, and restoring a backup from Settings › Backups.

---

### FR-TYP-01 Creating and editing a type on the phone (adds to AC-1…AC-30)

- **AC-50** **`New type` on the Menu page (D-3615).**
  - The `Types` heading of the Menu page has the `button` `New type`. It opens the sheet `New type` with `Name` (focused) and `Plural name`, `Cancel` and `Create`. Close, the scrim and system Back close it; nothing is written.
  - `Create` checks the names as types.md FR-TYP-01 AC-1…AC-3 and shows the same messages; it sends one `type_create` and writes one file, `.tegg/types/<key>.yml`. The type's settings open. Back goes to the Menu page, whose Types list has the new type.
  - It works in a complete and in any other vault.

  *(L5p)* Test: `fr_typ_01_ac50_new_type_on_the_phone`
- **AC-51** **Type settings on the phone (D-3615).** A defined type's page has the `button` `Type settings` in its header. It opens `type-settings/<key>`:
  - the heading `<Name> type settings` is in the app bar, the line `Applies to …` and the save state below it;
  - the sections, in this order, one below the other without a section list: General, Properties, Built in on every type, Card, Hidden properties, Embeds, Review workflow, Delete type. No `Views` and no `Templates`. Tag has no Card and no Hidden properties (D-693, D-728);
  - every label stands above its control, and the page doesn't scroll sideways at 360 × 800;
  - Back goes back to the type page.

  *(L5p)* Test: `fr_typ_01_ac51_type_settings_on_the_phone`
- **AC-52** **General settings commit as on the Mac (D-235, D-3615; T1).** In `book`'s settings:
  - `Name`, `Plural name` and `Description` each send one `type_patch` with the version last read on Enter, on leaving the field, and when system Back leaves the page with the field focused; an unchanged field sends nothing; hiding the app commits the focused field too, except `Folder in the vault`, where a half-typed name would move every note; a refused name shows its message and sends nothing;
  - a colour and an icon send one `type_patch` each. The icon picker is a panel at the bottom of the screen, full width, whose search field isn't focused, so the keyboard stays closed; system Back closes it without a write;
  - a `Conflict` shows the message that names the field and keeps the version on disk (NFR-REL-02);
  - a system type's `Name` and `Plural name` are disabled; a type file of a newer version or an unreadable one is read-only, as on the Mac (AR-07);
  - no note is written.

  *(L5p)* Test: `fr_typ_01_ac52_general_settings_on_the_phone`
- **AC-53** **Defining a type from its notes (D-251, D-3615).** The page of a type without a definition has the `button` `Create type "<value>"`. It opens the sheet with `Name` read-only, `Plural name` and `Folder in the vault`, and creates the type as the Mac's dialog does. *(L5p)* Test: `fr_typ_01_ac53_create_type_for_an_undefined_value_on_the_phone`

### FR-TYP-03 Properties on the phone (adds to AC-1…AC-14)

- **AC-15** **Adding and editing a property (D-3615; T1).**
  - `Add property` shows `Name` (focused), `Key` (derived from the name) and `Type`; `Add` sends one `type_patch` with `addAttribute`; a taken or reserved key shows its message. The property then shows on a note of the type, in its Properties tab, as not set.
  - A tap anywhere on a property's row, except on its icon, opens and closes it. Open, it offers what the Mac does: name, type (only wider ones, D-808), options, default, required, allowed types, description. Lists open as sheets, and system Back closes them first.
  - System Back with a changed name still focused saves it before the page closes.

  *(L5p)* Test: `fr_typ_03_ac15_add_and_edit_a_property_on_the_phone`
- **AC-16** **Order without dragging (D-3615).** The phone shows no drag handles. An open property has `Move <name> up` and `Move <name> down`; each option row and each row of the Card section has the same two buttons. Each tap sends one write (`moveAttribute`, the options or `moveOption`, `card`) and the button keeps the focus; the first row's `up` and the last row's `down` are disabled. *(L5p)* Test: `fr_typ_03_ac16_reorder_with_buttons_on_the_phone`

### FR-TYP-11 Card, hidden properties and embeds on the phone (adds to AC-1…AC-29)

- **AC-30** In `book`'s settings, the Card section's `Add property` opens a list at the bottom of the screen, and a choice adds it; `Remove <name> from the card` and `Reset to default` work; the checkboxes of Hidden properties and the choices of Embeds write as on the Mac. Each sends one `type_patch`. The example card fits the width. *(L5p)* Test: `fr_typ_11_ac30_card_hidden_and_embeds_on_the_phone`

### FR-TYP-04 Deleting a property on the phone (adds to AC-1…AC-14)

- **AC-15** **With values, in a complete vault (D-807, D-3615; T1).** `Delete property` shows the Mac's question with the counts of notes. Instead of naming Settings › Backups, it says `Undo restores the values and the property, until you close the message or quit Tegg.` Cancel, the area outside and system Back cancel the job and write nothing. The button removes the key from every note of the type, then the property from the type file. *(L5p)* Test: `fr_typ_04_ac15_delete_a_property_with_values_on_the_phone`
- **AC-16** **The result stays until it is closed (D-3615).** After a property, a type, a review switch or a folder change that wrote notes, the status above the bottom bar has `Undo` and `Close` and doesn't disappear by itself, as the phone has no `Undo …` command and no Backups page. `Undo` restores every file; `Close` removes the status. Both are at least 48 × 48 px. A later job's status covers it, and it shows again when that one goes. An `Undo` that leaves out notes changed since says how many and shows them, until it is closed; one that fails says so and can be tried again. On the Mac the status still goes after 5 s. *(L5p)* Test: `fr_typ_04_ac16_the_status_stays_on_the_phone`, `fr_typ_04_ac16_a_later_result_does_not_take_an_undo_away`, `fr_typ_04_ac16_an_undo_says_which_notes_it_left`
- **AC-17** **Without values (D-3615).** A property that no note has a value for can be deleted in every vault: the question says so (`No <type> on this phone has a value` where not every note is there), and only the type file is written. *(L5p)* Test: `fr_typ_04_ac17_delete_an_empty_property_on_the_phone`
- **AC-18** **Multi-note changes only in a complete vault (D-2007, D-3615; T1).** In any other vault:
  - `Folder in the vault`, the `Review workflow` switch, `Delete property` of a property with values and `Delete type` are disabled, each with the Mac line visible below it and as its description; taps send nothing;
  - everything else on the page works (AC-52 of FR-TYP-01, AC-15 and AC-16 of FR-TYP-03, AC-30 of FR-TYP-11);
  - when `sync_state` changes to a complete vault while the page shows, they become enabled.

  *(L5p)* Test: `fr_typ_04_ac18_multi_note_changes_need_every_note`

### FR-TYP-05 Deleting a type on the phone (adds to AC-1…AC-10)

- **AC-11** In a complete vault:
  - a type without objects: the question, then one `type_delete`; the page of `Page` opens, and the Menu page no longer lists the type;
  - a type with objects: the question with the counts and AC-15's sentence about Undo; the objects go to `.trash/` and the type file goes; the page says that the type is gone, with `Undo` and without `Open Trash`; `Undo` brings back the objects and the type;
  - a system type has no delete button.

  *(L5p)* Test: `fr_typ_05_ac11_delete_a_type_on_the_phone`

### FR-TYP-12 The review switch and the folder on the phone (adds to AC-1…AC-18)

- **AC-19** In a complete vault the `Review workflow` switch asks with the count and changes the notes as FR-TYP-12 AC-5…AC-11, and a new `Folder in the vault` moves the type's notes and rewrites the links as type-moves.md, with the line that says how many move while typing. A note that was open stays reachable at its new path. *(L5p)* Test: `fr_typ_12_ac19_review_and_folder_on_the_phone`

### AR-03 The phone's core and shell (adds to AC-1…AC-20)

- **AC-21** **Only the type jobs are allowed (D-3615, D-2007; T1).** With the Android shell's core options (`bulk_jobs: false`):
  - without `allow_type_jobs`, `ValueRemove`, `ReviewSwitch`, `TypeDelete` and `FolderMove` are refused with `Unsupported`, and nothing is written;
  - with it, each of them gives the same files as on the desktop, and its `Undo` restores every file's bytes and `Redo` applies it again. `FolderMove` is allowed only for one type;
  - every other job stays refused and writes nothing: type moves, tidy (`FolderMove` without a type), tag renames and deletes, merges, Inbox jobs, restore, conversion, import, and, without `allow_note_rename`, note renames. No tidy job starts;
  - `allow_note_rename` alone allows none of them.

  *(L4)* Test: `ar_03_ac21_only_type_jobs_on_the_phone`
- **AC-22** **The shell's commands (D-3615).** `type_create`, `type_patch`, `type_delete`, `folder_move_preview`, `value_remove_start`, `review_switch_start` and `type_delete_start` are registered on Android, have their capabilities and aren't refused by the client. `starter_add`, `type_move`, `type_move_plan`, `tidy_now` and the rest of RA2's groups J and V stay excluded. *(L2, L4)* Test: `ar_03_ac22_type_commands_on_android`

- **AC-23** **The shell checks too (D-3615; T1).** Where not every note is there, the shell refuses `type_delete`, `value_remove_start`, `review_switch_start`, `type_delete_start` and a `type_patch` that sets the folder or the review workflow with `Unsupported`, before any write; a `type_patch` with other changes is accepted. `TypeOp::needs_every_note` tells them apart. *(L4, L1)* Test: `ar_03_ac23_which_type_changes_need_every_note`, `ar_03_ac23_the_shell_checks_first`

### FR-SYN-06 Type changes and Drive (adds to AC-1…AC-73)

- **AC-74** **Type changes reach Drive without loss (D-3615; T1).** With `DirRemote` and a vault in step:
  - a type created and a property added on the phone are on Drive after the next run, with the phone's bytes; a second run transfers nothing;
  - a property with values deleted on the phone: Drive holds every changed note and the type file with the phone's bytes, and no conflict copy;
  - when Drive has another edit of one of those notes before that run, both versions are kept, one as a conflict copy (RA25);
  - a type with objects deleted on the phone: the objects are in the vault's `.trash/` on Drive (D-2745), and the type file is in Drive's own trash, as other files than notes.

  *(L4s)* Test: `fr_syn_06_ac74_type_changes_reach_drive`

### FR-UX-04 Touch targets in type settings (adds to AC-1…AC-27)

- **AC-28** On the type settings page, the `New type` sheet and their sheets and questions, at 412 × 915 and 360 × 800: every control's hit area is at least 48 × 48 px (a checkbox or switch counts with its label), text fields have 16 px text, nothing is cut off or overlaps, and with the keyboard up the focused field is in view. *(L5p)* Test: `fr_ux_04_ac28_type_settings_touch_targets`

### FR-UX-03 Type controls are commands (adds to AC-1…AC-74)

- **AC-75** `type.new` is in the phone's commands with an open vault, `type.openSettings` on a defined type's page, and `type.changeIcon`, `card.add` and `card.reset` on the settings page. Every control of the page runs a registered command. The commands of what the phone leaves out (`views.*` except the tabs' `views.tab:<name>`, `views.next` and `views.previous`, `vault.addStarterTypes`, `note.changeType`, `job.undo.*`) stay hidden. *(L5p)* Test: `fr_ux_03_ac75_type_commands_on_the_phone`

### FR-UX-05 Type settings in both themes (adds to AC-1…AC-48)

- **AC-49** In the light and the dark theme the page's texts, borders and states pass the contrast checks of FR-UX-05. *(L5p)* Test: `fr_ux_05_ac49_type_settings_in_both_themes`

## Owner checks (manual)

On the owner's phone, with a test Drive folder and never the real vault (D-62): create a type, add two properties, delete one that has values, undo it, and compare the files with the Mac after both have synced.

## Changed criteria

These said that the phone can't do it; they now hold for the rest of what they list: android-shell.md RA2 group J and AR-03 AC-11; android-phone.md RA9 `Not offered`, RA10 item 4, RA11's `Type page` row and the command list; android-edit.md "Still not on the phone"; android-menu.md RA35 (`New type`); types.md FR-TYP-12 AC-10 and AC-12 (the phone's job).

## Known limits

- A job that Android ends halfway has no banner, as on the Mac (ms4-jobs §14.6): the property or the type is still there, and the same action again finishes the rest. An `Undo` of a deleted type that Android ends halfway has no banner either; what is still in `.trash/` can be restored on the Mac.
- After a type with objects is deleted on the phone, restoring one of them on the Mac doesn't bring the type back: the type file is in Drive's own trash. `Undo` on the phone does.
