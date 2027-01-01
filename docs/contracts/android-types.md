# Contract: managing types on the phone (D-3615)

ACs: `docs/acceptance/android-types.md`. The Mac's interfaces are unchanged: types (ms3-shell §14.7), folder moves (ms4-jobs §14), deletes and the review switch (ms4-jobs §14.9, §15), the card (v1-cards §6, §7).

## 1. The core (`tegg-jobs`)

- `Jobs::allow_type_jobs(&self)`: on an engine with bulk jobs off (`disable_bulk`), `start` with `JobOp::ValueRemove`, `ReviewSwitch`, `TypeDelete` and `FolderMove { type: Some(_), .. }`, and `Undo` / `Redo` of a job of those kinds, work as on the desktop, and so does `resolve_interrupted` of an interrupted undo or redo. `FolderMove { type: None, .. }` and every other op stay `Unsupported`. Neither switch allows the other's jobs; an interrupted undo or redo can be resolved with either, as the journal doesn't say of which job it is. On an engine with bulk jobs on it has no effect.
- An undone `FolderMove` needs no type: its job's op decides.

## 2. The shell

- `open_synced` calls `allow_type_jobs()` after `allow_note_rename()`. A vault in shared storage never gets it.
- `type_create`, `type_patch`, `type_delete`, `folder_move_preview`, `value_remove_start`, `review_switch_start` and `type_delete_start` join `commands::ANDROID`, the Android handler and `capabilities/android.json`. They leave RA2's group J and `ANDROID_EXCLUDED`.
- In a vault that isn't complete (`can_rename` is false), `type_delete`, `value_remove_start`, `review_switch_start`, `type_delete_start` and a `type_patch` with a `set folder` or `review` op are refused with `Unsupported` before any write. `TypeOp::needs_every_note(&self) -> bool` is true for the folder and the review op.

## 3. The page

- Routes: `type-settings/<type>` leaves `PHONE_NOT_OFFERED`.
- `TypeSettingsPage` has the prop `complete: boolean` (true on the Mac; on the phone `route === 'builtIn' && canRename`). With `false`, the controls of multi-note changes have `aria-disabled="true"` (the folder field: `disabled`), `aria-description` with `ts.onMac`, and the text below them in an element `[data-on-mac]`.
- On the phone `SettingsLayout` gets `nav={null}`; `Views` and `Templates` aren't rendered.
- Move buttons, on the phone instead of the handles: `button`s `Move {name} up` / `Move {name} down` with `data-command` `typeSettings.moveUp` / `typeSettings.moveDown` (a property; an option) and `card.moveUp` / `card.moveDown` (a card row). At the ends they have `aria-disabled="true"` and stay focusable.
- `NewTypeDialog` has `sheet?: boolean`: its content in a phone `Sheet`.
- `Dialog`, the icon picker and the card's add list register a Back layer (android-phone §8.5) on the phone. The icon picker and the add list are fixed to the bottom of the screen there, over a scrim `.phone-scrim`, and don't focus their search field. The lists of a property's `Type` and a status option's state and an option's colour (`SettingsOptions`) open as the phone's options sheet, above the navigation bar like every sheet.
- `commitFocusedProperty()` also blurs a field inside `.type-settings`, so `go`, `step` and system Back commit it. Hiding the app commits it with `commitHiddenTypeField()`, except a field with `data-keep-draft` (the folder); the `hidden` upload follows the write.
- `JobStatus` on the phone: a done status with `undo` of a job followed by `confirmDelete` or a folder move has no `hideAfter` and has the `button` `Close` (`data-command="job.status.close"`).
- `PHONE_HIDDEN_COMMANDS` loses `type.*`, `card.edit` and `typeSettings.*` for the commands of FR-UX-03 AC-75; the page's controls, the sheets' and `job.status.close` are listed while they show (`PHONE_OWN`, android-edit §13.3), also where a hidden prefix covers them; `ANDROID_HIDDEN_COMMANDS` loses `type.new`.

## 4. Strings

`ts.onMac` `Do this on the Mac. This phone may not have every note.` · `ts.moveUp` `Move {name} up` · `ts.moveDown` `Move {name} down` · `ts.order` `Order` (the label of an open property's move buttons) · `delProp.undoPhone` `Undo restores the values and the property, until you close the message or quit Tegg.` · `deleteType.undoPhone` `Undo brings the {plural} and the type back, until you close the message or quit Tegg.` · `reviewSwitch.undoPhone` `You can undo this until you close the message or quit Tegg.` · `job.status.close` `Close` · `job.undo.failed` · `job.undo.skipped` · `job.interrupted.typeUndo` · `delProp.noneHere`.

## 5. Tests

- L5p: `app/webkit/phone_types.ac.test.ts` with `startSyncPhone` (`syncFake({ canRename })` gives a complete vault, `syncFake({ route: 'shared' })` another one). The fake core's type and job commands are the desktop's.
- L4: `crates/tegg-core/tests/ac_android_types.rs`; L4s: `crates/tegg-sync/tests/ac_phone_types.rs`; the command lists: `app/test/android_types.ac.test.ts`, `app/src-tauri/tests/ac_android_commands.rs`.
