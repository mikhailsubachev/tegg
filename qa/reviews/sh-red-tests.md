# Red-test review: SH (share to Tegg on Android, FR-CAP-08)

Reviewer: `test-reviewer` agent (TS-I8, D-3497), before the red commit `410cee04`. Saved after the build.
All findings below were given to `test-author` and fixed before that commit; `./verify check-red 410cee04` passed.

Tests: `crates/tegg-core/tests/ac_share.rs`, `app/src-tauri/tests/ac_android_share.rs`, `packages/doc/test/share.ac.test.ts`, `app/test/android_share.ac.test.ts`, `tools/qa/test/apk_check_share.ac.test.ts`, `app/webkit/phone_share.ac.test.ts`, `app/e2e-android/android_share.ac.test.ts`, plus support files and the five changed tests.
Verdict: fix first

Findings 1-4 would fail against a correct implementation. I judged everything by reading; nothing was compiled or run.

## Findings

### Fails with a correct implementation
1. [fix] `tools/qa/test/apk_check_share.ac.test.ts:22` `fr_cap_08_ac1_manifest_intent_filters_are_read`: in the synthetic `aapt2` tree, `E: intent-filter` is indented 10 spaces, the same as `E: activity` (line 44). The filters are therefore siblings of the activity, not children. A parser that works like the existing `manifestComponents` in `apk-check.ts` (children are lines indented deeper) returns `[]`. Indent `filterTree` by 4 more: filter 14, action/category/data 18, attributes 20. (AC-1, item 6)
2. [fix] `app/webkit/phone_share.ac.test.ts:120` `fr_cap_08_ac11_sheet_elements`: `getByRole('list').filter({ has: fileRemove(page) })` passes a locator rooted at `page -> dialog` into `has`. Playwright resolves `has` relative to each list, so it looks for a dialog inside the list and matches nothing. Use `has: page.getByRole('button', { name: /^Remove (?!#)/ })`. (AC-11, item 5)
3. [fix] `crates/tegg-core/tests/ac_share.rs:377` `fr_cap_08_ac9_files_without_a_name_get_one_from_the_content`: the input `"Ča\u{30c}"` puts the caron on the `a`, so its NFC form is `Čǎ`. Line 380 expects `Čač`. The input should be `"Čac\u{30c}"`. (AC-9, item 2)
4. [fix] `crates/tegg-core/tests/ac_share.rs:864` `fr_cap_08_ac37_no_existing_file_is_overwritten`: in the `File(0)` intruder round the attachment becomes `Truhlík (2).jpg`. The standard link encodes both space and parentheses (`tegg_format::standard::standard_path`), giving `Truhlík%20%282%29.jpg`. The test decodes only `%20`, so `bytes_of` returns `None`. Use `tegg_format::standard::percent_decode`. (AC-37, item 2)

### Races (the push gate repeats changed WebKit files with no retry)
5. [fix] `app/webkit/phone_share.ac.test.ts:209` `fr_cap_08_ac15_edits_are_saved_as_shown`: `savedNote` waits only for the file write. `arrive` then `sheetUp` can pass on the old, still open sheet, and `fill('')` edits that one. Call `await gone(page, ...)` before `arrive`, or wait for the title to read `Tip na víkend`. (AC-15, item 3)
6. [fix] same file `:467-469` `fr_cap_08_ac30_unsupported_content_message`: `pending().length === 1` is true before the page re-renders. `must(m1())` then matches the old M1, and the `/isn’t an image/` count is read once from it. Wait with `eventually` for that count to be 0 before pressing Back. (AC-30, item 3)
7. [fix] same file `:508-510` `fr_cap_08_ac31_cancel_back_and_a_gone_vault`: the two M2s look identical, so `must(m2())` passes on the old one and Back can land while Cancel is still running. Wait until `done(page)` has one entry and the following `share_current` call in `core.calls()` has ended. (AC-31, item 3)
8. [fix] same file, single reads right after an action or appearance. Use `eventually` for:
   - `:315`, `:472`, `:569`, `:648` (`done(page)`)
   - `:193` (chips after Enter)
   - `:327` (Save enabled right after the sheet appears)

   At `:390` (AC-20, Save branch) and `:671`, `tapSave` doesn't wait for the sheet's values. A tap on a still disabled Save is ignored and `gone` times out; wait for the title first. (item 3)

### Passes when the app is wrong, or an AC part is missing
9. [fix] `phone_share.ac.test.ts:191` `fr_cap_08_ac14_tag_field` and `packages/doc/test/share.ac.test.ts:242` `fr_cap_08_ac15_…`: NFC de-duplication is never exercised. `'Zahrada'` and `'doma'` have no diacritics, so `.normalize('NFD')` changes nothing. Use `'Zahrádka'.normalize('NFD')` and `'zahrádka'.normalize('NFD')`. (AC-14, item 1)
10. [fix] `app/webkit/phone_share.ac.test.ts:268` `fr_cap_08_ac16_keyboard_keeps_buttons_visible`: after the first viewport the last `imeCalls()` entry is already `false`. The second and third "first Back hides the keyboard" checks can pass with no new hide call. Record the length before Back and require a new `false` entry. (AC-16, item 6)
11. [fix] same file `:352` `fr_cap_08_ac19_file_list_and_remove`: only the preview `src` string is checked. A preview that answers 404 passes at L5p and LA. Add `eventually` on `naturalWidth > 0`. (AC-19, item 6)
12. [fix] same file `:752-767` `fr_cap_08_ac45_themes_and_touch_targets_messages_*`: M1-M4 are checked only at 412 × 915. AC-45 asks for no cut-off or sideways scroll at all three viewports; loop them, as the sheet test does. (AC-45, item 1)
13. [fix] `ac_share.rs:878` `fr_cap_08_ac41_capture_is_in_the_inbox`: "at the top of the Inbox" is checked nowhere. L4 uses `any`, and the LA vault has no other inbox item. Seed an older unreviewed note and assert `inbox_list()[0]`. "In search and in its type's page at once" is also unchecked at L4, L5p and LA. (AC-41, item 1)
14. [fix] `app/e2e-android/android_share.ac.test.ts:388-392` `fr_cap_08_ac38_…`: `draftStored` waits for the text and title only. A draft written before the Remove tap satisfies both, so the kill can lose the removal and fail a correct app. Also wait for `"removed":[1]`. (AC-38, item 3)
15. [question] same file `:420-424` `fr_cap_08_ac34_one_save_per_share`: as far as I know, `settings put global always_finish_activities 1` may not reach the running ActivityManager. Nothing proves the activity was recreated. Set a `window` marker before `home()` and assert it is gone after `resume`; if it survives, the setting didn't take effect. (AC-34, item 6)
16. [question] same file `:64-69` `fromRecents` (AC-35): no other LA test drives Recents. `tapText('Tegg')` assumes the node with that text is the task card, not the card's app icon (which opens a menu), and that the card is far enough on screen. Check this on the first LA run. (item 5)
17. [question] same file `:479-492` `fr_cap_08_ac36_…`: a kill during the second 80 MB write can leave `.Dva.jpg.tegg-tmp`. Vault open only removes temps older than a minute, and `tree()` lists hidden files. This passes only if the retry reuses and renames that temp. If that isn't guaranteed, exclude `*.tegg-tmp` from this comparison. (AC-36, item 3)

### Fake core, environment and contract
18. [question] `app/ui/test/fake-core.ts:2833` `saveShare`: the note path is planned before the media objects exist. It doesn't avoid their stems as contract §7.2 step 1 requires; a PDF saved under its own name gets no ` (2)`. No current L5p test hits this. Fix it or note the simplification. (AC-24, item 2)
19. [fix] `app/src-tauri/tests/ac_android_share.rs:94` `fr_cap_08_ac42_saved_share_uploads`: `now: SystemTime::now()` should be the fixed `NOW`, as in `ac_share.rs`. (item 4)
20. [question] `app/test/android_share.ac.test.ts:89` `fr_cap_08_ac46_…`: the test wants `R.string.share_saved` in the plugin's Kotlin, but contract §1 declares the string only in the app module. The library module can't see app resources, so the build will also need it in `tegg-android/.../res/values/strings.xml`. The test still holds; the contract should say so. (AC-46, item 2)
21. [question] `android_share.ac.test.ts:259` (AC-29): L4 writes entries the way Kotlin should, so Kotlin's exact 200 MB boundary is untested. A Kotlin copy that refuses a file of exactly 200 × 1024 × 1024 bytes would pass everything. Consider adding that file to the LA run. (AC-29, item 1)

## Checked, no finding
- **Changed existing tests:** all five remove only `capture_context`, `capture_create` and `capture_links`, or add the four share commands and the count of twenty-seven. None is weakened beyond D-3575. `phone-writes.ts` matches contract §5.2.
- **Keyboard sizes (AC-16):** 360 × 450 and 915 × 200 are workable. At 915 × 200 the heading and type row will have to scroll with the fields, which contract §10.1 allows.
- **Sheet geometry:** AC-17 and AC-45 assume `role="dialog"` is the panel, not the full-screen layer. That matches the existing `Sheet` component.
- **Fixture facts:** the byte sizes in AC-19 (159, 105, 1107) match the media files.
