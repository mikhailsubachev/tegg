# Red-test review: renaming a note on the phone (D-3601)

`test-reviewer`, 2026-12-27, on the `test-author`'s tests before the red commit: `ac_android_rename.rs`, `ac_phone_rename.rs`, `phone_rename.ac.test.ts`, the device test in `android_sync.ac.test.ts` and the changed Android command and platform tests. Five findings, all applied before the red commit; AC-28's text was corrected to `{n} notes not updated` (D-731).

Every new test was red with an assertion failure, not an error of its own.
