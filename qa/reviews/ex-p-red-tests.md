# Red-test review: ex-p (export on the phone)

Reviewer: `test-reviewer` agent (TS-I8, D-3497), before the red commit `0234efd`, 2026-12-28.
Tests: `app/webkit/phone_export.ac.test.ts`, `app/test/export_remote.ac.test.ts`, `crates/tegg-core/tests/ac_export_sweep.rs`, `app/src-tauri/tests/ac_phone_export.rs`, `app/e2e-android/android_export.ac.test.ts`.
ACs: FR-EXP-01 AC-8…AC-14, FR-EXP-02 AC-14…AC-19. Contract: `docs/contracts/android-export.md`.

This is a summary written by the building session; the agent's own text wasn't kept.

| Finding | Done |
| --- | --- |
| Holds of the two making commands were too short to act in while they ran | Longer `holdMs` |
| "Downloads nothing" (AC-16) was read before a late `sync_fetch` could come | The test waits before it counts |
| Real-app tests took the vault's state before the note was open, so opening it could count as a change | Taken after `openNote` |
| AC-19 had no real-app test that an export sweeps the cache | Added |

Red run: 61 of 61 L5p tests, 6 of 6 L1 and 5 of 5 sweep tests failed by assertion.

Found during the build: the setup line of `fr_exp_02_ac16_a_file_only_on_drive_is_missing` named the image without its width (`|300`), and was corrected.
