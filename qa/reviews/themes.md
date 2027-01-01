# Review: themes Cream and Anthracite, and the footer buttons (D-3611; FR-UX-05 AC-44…48, FR-SET-02 AC-13…17, FR-UX-01 AC-14…16)

Branch: claude/project-thread-xjm63v. Date: 2027-01-01.

## Red tests (`test-reviewer`, before the red commit): fix first, all points fixed

- The default pair (Light and Dark) is asserted by value, the phone's sheet is found by its accessible name, and the stored state is read once per assertion.
- Two guards that pass before the build are held back from the red commit and come with the build: `fr_ux_05_ac44_light_and_dark_keep_every_value`, `fr_set_02_ac14_phone_a_ui_state_without_the_pair_gives_light_and_dark`.

## Build (`qa-reviewer`, read only): not ready

No data-safety or theme-logic defect found.

- **[major, fixed]** In a Mac window under about 1,100 px the five themes ran past their column (FR-UX-02 AC-22): the control wraps at every width. Test `fr_ux_02_ac22_the_five_themes_fit_their_column`, seen to fail at 1,024 px without the fix.
- **[major, fixed]** No record of the red-test review: this file.
- **[minor, fixed]** A needless `l6-name` marker; `android-phone.md` RA10 and FR-NAV-04 AC-13 named only the version button; the real-app theme test could not tell `Theme`'s Dark from `When dark`'s.
- **[blocker, open]** The push gate has not run. It runs once, on the Mac, on the branch that combines this change with three others.

Found while building and fixed: the phone's settings pages used only the 168 px column of the section list the phone doesn't have.

## Not run

The Mac gate, the real-app tests (`app/e2e/themes.ac.test.ts` has never run), a real phone.

## Run in the cloud container

- App unit tests: 945 of 951 pass; the 6 others need macOS, signing keys or the full history, or are the large-graph timing test.
- WebKit: the 23 desktop and phone files that touch themes, settings, the sidebar or the Menu page pass, except `fr_lnk_10_ac2_changing_the_type_preview_list_updates_the_open_strip` (2 s limit): it fails with 2 or 3 workers on `main` as well, and passes alone on both.
- Rust: the app's library tests (17) pass with the two macOS-only window lines taken out for the Linux build. The integration tests were not run.
