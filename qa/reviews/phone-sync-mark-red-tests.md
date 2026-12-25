# Red-test review: phone sync mark

FR-UX-07 AC-19, AC-20; D-3592, D-3593, 2026-12-25. Reviewer: `test-reviewer` agent (read-only, without the implementation).
Tests: `app/webkit/phone_sync_status.ac.test.ts`, `phone_sync_quality.ac.test.ts`, `phone-sync.ts`, `app/test/android_sync.ac.test.ts`, `app/e2e-android/android_sync.ac.test.ts`
Verdict: fix first. Outcome: the [fix] findings were fixed before the red commit d6455766.

## Findings
- [fix] Nothing compared the places with and without `Syncing` on the other tabs. Outcome: the mark is on the Note tab only (their line holds the title, which could wrap); the test checks that it is absent there.
- [question] A long title on those tabs could wrap. Outcome: as above.
- [fix] The 360 px test's "isn't cut off" check couldn't fail: it measures the text's own box now.
- [fix] The LA test claimed the 1 s limit it can't measure: reworded; L5p measures it.
- [fix] No test for the line under the indexing line: added to `fr_ux_07_ac19_sync_status_line`.
- [question] Typing during a run had no test: `fr_ux_07_ac20_typing_while_files_move` checks the text, the focus and the save. The NFR-PERF-06 AC-8 frame bounds during a run stay unmeasured (an older gap).
