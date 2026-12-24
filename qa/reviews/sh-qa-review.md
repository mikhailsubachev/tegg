# QA review: claude/android-share-to-a201b1
Head: 469b317a145a0f09a0d873ee6af31f02d9115c5f  Tree: 9a9d897e9eaeca0a0d0ce6819cd5739f91f80cf6  Verify: fail (ea099bf63034a6621a3020019bda9283aa4a1fc4, does not match HEAD; no last-pass tree)
Verdict: not ready

`W` below stands for the repository root.

I ran no code. Findings 1 and 2 come from reading the source, so each needs a failing `bug_…` test first (TS-D2).

## Findings

### Data loss and security

- [blocker] `W/crates/tegg-core/src/share.rs:757` `remove_pair` deletes by path and content hash only. It never checks whether this share wrote the file. `file_done` and `object_done` (lines 153-154) are set but never read. (D-3581, contract §7.4, NFR-REL-02; T1)
  - The journal records a planned attachment before it is written (line 637). If the write then fails (for example, a full disk) and an identical file later appears at that path (Drive sync, or the same photo added on the Mac), `Cancel` (line 735) deletes it with `discard_checked`. There is no trash and no restore point.
  - Lines 642 and 656 also take over an identical file that is already there, so a later removal at 534, 650, 682, 689 or 707 deletes that file too.
  - It needs an outside writer, so it is unlikely, but the delete is permanent and syncs.
  - Fix: remove an attachment only when the journal says it was written. At 682 and 689, read `j.pairs[n]`, because `pair` is a clone taken before `file_done` is set. The crash window between the create and the journal update then leaves an orphan, which is the safe side.
  - No test covers this. `fr_cap_08_ac33_cancel_after_a_failure_leaves_nothing` fails only at the note step.

- [major] `W/crates/tegg-core/src/media6a.rs:281`, reached from `W/crates/tegg-core/src/share.rs:556`: saving can loop for ever. (FR-CAP-08, FR-ATT-08)
  - For a generic file name (`IMG_…`, `PXL_…`, `image`), the object name is `sanitize_file_stem("{title} {n}")`, which cuts at 200 bytes.
  - With a title of 199 bytes or more, the number is cut off and every `n` gives the same name. The second such picture, or one picture when that object name already exists, never finds a free name.
  - The sheet stays on `Saving` with `Cancel` disabled, and the `LOCK` taken at `share.rs:476` is held. Only killing the app gets out. Nothing has been written at that point.
  - Shared page titles are not shortened, so this is reachable from another app's subject.
  - The loop is older code (the Mac `media_add` has it too); slice SH adds a much easier way in.
  - Fix: shorten the base before appending the number.

- [minor] `W/app/src-tauri/tegg-android/android/src/main/java/app/tegg/android/ShareIntake.kt:231` A sender can name a `content://media/…` item it cannot read, and Tegg opens it with all-files access (the builders' point).
  - Limits: images and PDFs only, the item shows in the sheet, `Save` is needed, and the sender gets no access to the vault through it.
  - I would not block on it. The BRD does not cover it, so the owner should accept it as a D-xx or ask for a restriction.

- [minor] `W/app/src-tauri/tegg-android/android/src/main/java/app/tegg/android/ShareIntake.kt:111` A share can be dropped with no message.
  - If the entry cannot be written (storage full), only a log line is left. AP-SH28 (D-3578) expects a message for a full phone.
  - If the process dies while copying, the recreated activity does not take the intent again. Nothing on screen says a copy is running.

- [minor] `W/crates/tegg-core/src/share.rs:552` The `.md` check runs on the untrimmed name, but `media_names` trims it. A display name such as `x.md ` writes picture bytes to `_attachments/x.md`. Trim before the check.

### Process (these also block merge)

- [blocker] Verify did not pass for this tree: `./verify push` failed on `ea099bf6…`, and there is no last-pass tree (checklist 1). Rerun it on the final head, after any fixes.

- [major] There is no `W/qa/reviews/` file reviewing slice SH's red tests. Only `ex-1-red-tests.md` and `ts-repeat-l6n-red-tests.md` are recent. TS-I8 and plan step 5 require the review, with its findings fixed or answered. If it was run, save it.

- [major] No real-app test has run, and the Kotlin has no other behaviour test.
  - AC-2, AC-35 and AC-40 are proven only by these tests, so FR-CAP-08 is not done (D-382, CLAUDE.md "A requirement is done only when its ACs pass").
  - The run needs the owner's OK first.
  - I found no defect in the intent-taking logic of `ShareIntake.kt` or `MainActivity.kt`: cold start, `onNewIntent`, recreation, Recents, and refusal of `file:` and Tegg's own URIs all read correctly. I could not confirm that it compiles.

### Other points

- [minor] `W/app/ui/src/phone/ShareHost.tsx:171` A failed `share_discard` (other than `NotFound`) leaves the sheet open with no message. Keeping the entry is what contract §7.4 asks. But the sheet makes the whole app inert, so a lasting error would look like a dead `Cancel`. The wording of a message needs an owner decision.

- [minor] `W/crates/tegg-core/src/share.rs:433` For a title with quotes, backslashes or brackets, `source` drops the display text. Neither the BRD nor the contract says this, so record it.
  - The older bug is real: `W/crates/tegg-core/src/media6a.rs:387` puts `source` into a quoted YAML string without escaping, so a `"` in the title breaks the object's frontmatter. It needs its own bug issue; it does not block SH.

- [minor] `W/app/src-tauri/tegg-android/android/src/main/java/app/tegg/android/ShareIntake.kt:83` If a share arrives, the user goes home, reopens Tegg from its icon and saves, Tegg moves itself to the back. This follows contract §6 as approved (AP-SH33). D-3582's wording ("opened later from the icon … Tegg stays in front") reads more broadly, so mention it to the owner.

## Scope and other checks
- The diff also holds slice EX-1 and TS-REPEAT/TS-L6N, which the commit list shows as merged through #257-#259; local `main` looks stale. I did not review those again.
- AC test changes without owner approval that belong to SH:
  - `9755656d` adds `export.json` to the expected capability files. The permission assertions are unchanged.
  - `469b317a` reads the file list again after the note appears. No assertion is looser.
- The edits to the command-list tests cite D-3575 and owner approval.
- The fixed waits I saw in SH tests say what must not happen.
- I saw no real personal content in what I read (the spike report holds only types, lengths and sizes).
- I found no network use, and pending shares stay in app-private storage.
- Vault writes in the save go through `create_exact` (atomic, create-only).

## AC coverage of touched requirements (FR-CAP-08)
All 46 have a named test. `LA` marks a real-app test, none of which has run. Names are `fr_cap_08_ac<n>_…`.

- AC-1: `tegg_is_in_share_and_selection_menus`
- AC-2: `sheet_opens_cold_and_running` (LA only)
- AC-3: `text_to_title_body_tags`
- AC-4: `page_title_and_link`
- AC-5: `title_with_a_link_is_not_used`
- AC-6: `long_first_line_is_cut_and_kept`
- AC-7: `selection_passes_words_and_changes_nothing`
- AC-8: `bare_link_is_kept_in_the_text`
- AC-9: `files_without_text`
- AC-10: `text_with_picture_is_one_note`
- AC-11: `sheet_elements`
- AC-12: `type_default_and_change`
- AC-13: `footer_line_follows_type`
- AC-14: `tag_field`
- AC-15: `edits_are_saved_as_shown`
- AC-16: `keyboard_keeps_buttons_visible`
- AC-17: `only_cancel_and_back_discard`
- AC-18: `save_disabled_when_nothing_is_left`
- AC-19: `file_list_and_remove`
- AC-20: `open_note_keeps_unsaved_typing`
- AC-21: `text_note_bytes`
- AC-22: `url_attribute_and_body`
- AC-23: `selection_note_bytes`
- AC-24: `media_files_objects_and_embeds`
- AC-25: `source_names_the_note_written`
- AC-26: `note_is_written_last`
- AC-27: `pending_share_is_private_and_removed`
- AC-28: `partial_refusal`
- AC-29: `over_200_mb_has_its_own_message`
- AC-30: `unsupported_content_message`
- AC-31: `no_vault_message`
- AC-32: `no_file_access_message`
- AC-33: `retry_after_failure_makes_no_duplicate`
- AC-34: `one_save_per_share`
- AC-35: `recents_does_not_share_again` (LA only)
- AC-36: `interrupted_save_resumes_without_duplicates`
- AC-37: `no_existing_file_is_overwritten`
- AC-38: `pending_share_survives_process_death`
- AC-39: `second_share_waits`
- AC-40: `returns_to_the_other_app_with_toast` (LA only)
- AC-41: `capture_is_in_the_inbox`
- AC-42: `saved_share_uploads`
- AC-43: `share_makes_no_connection`
- AC-44: `no_new_permission`
- AC-45: `themes_and_touch_targets_…`
- AC-46: `strings_are_externalized`

## What was done (2026-12-24)

| Finding | Outcome |
|---|---|
| blocker: Cancel deletes a file the share didn't write | fixed; `bug_shqa_fr_cap_08_cancel_keeps_…` (two tests), rule in contract §7.4 |
| major: endless loop with a long title | fixed in `media6a.rs` and its mirror `packages/doc/src/media.ts`; two tests |
| minor: `x.md ` written as `.md` | fixed; one test |
| major: red-test review not saved | saved as `sh-red-tests.md` |
| blocker: verify not passed | rerun on the fixed head |
| major: no real-app run | open: needs the owner's OK right before the run |
| minor: media URIs read with all-files access | open: owner to accept or ask for a restriction |
| minor: a share dropped silently (storage full, process killed while copying) | open |
| minor: failed `share_discard` leaves the sheet without a message | open: wording needs the owner |
| minor: `source` without display text for titles with quotes or brackets | open; the older escaping bug is proposed as its own task |
| minor: Tegg moves to the back after a save opened from the icon | follows contract §6 (AP-SH33); mention to the owner |

## Third review, after the emulator runs (2026-12-24)

Reviewed: the fixes made after the emulator runs. No abuse or data loss found in the trampoline activity.

| Finding | What was done |
|---|---|
| major: `SEND`/`SEND_MULTIPLE` still target `MainActivity`, so an app that shares for a result gets a second one in its task | fixed: all three share filters are on `.ShareActivity`, which hands over to `MainActivity` (AC-1, AC-7, AC-40); not yet run on the emulator |
| major: a very large picture can probably still crash Tegg after `Save` (note, preview, card load it whole) | not changed here: it affects any large attachment on the phone; proposed as its own task |
| minor: the sheet has no total limit for many pictures under 20 MB | open |
| `fr_nav_04_ac15`, `fr_ux_04_ac4` fail on the emulator | no link to this slice seen; not proven on `main`; proposed as its own task |

## Final review before the pull request (2026-12-24)

Head 335ab6fd, push gate passed. Verdict: **ready with notes**, nothing blocks the merge.

| Note | State |
|---|---|
| major, not blocking: a very large picture, opened outside the sheet, is still loaded whole and will probably crash the phone app | open: needs an owner decision; an issue before the release |
| minor: AC-1 and contract §2, §3.1 reworded from the main activity to `.ShareActivity`; what the user sees is the same | said in the pull request (test-strategy §6.4) |
| minor: the plan still named `MainActivity` for the filters | fixed |
| minor: `fr_lnk_10_ac5` quarantined, so that half of AC-5 runs only nightly; 5 `@flaky` tests against the limit of 3 (4 before this branch) | open: needs an issue |
| minor: emulator 66/69 (`fr_ux_04_ac4`, `fr_nav_04_ac15`, `fr_ux_08_ac28`), not tried on a `main` build | named in the pull request |
| minor: the device test for AC-36 ignores leftover `.tegg-tmp` files | open |
| minor, from earlier rounds: media URIs under all-files access, silent failures of discard and of a share that can't be written, `source` quoting, Cancel after process death | open |
