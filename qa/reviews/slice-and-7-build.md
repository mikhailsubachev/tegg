# QA review: claude/android-views (slice AND-7, re-review)

Head: 7fe543c346a7e0aded0c47e25206232b809177e8 · Tree: a5700850f0aa78f84cccaf59a46418d099d8d338 · Verify: push pass on this tree
Verdict: **ready with notes**: no blockers, no majors.

The earlier review said "not ready" only because `./verify push` had not passed. Its majors were fixed in 77c39301.

## Changes since the last review (77c39301..HEAD)

- **d300570b, decision order:** BRD §3 runs D-3390 … D-3399, D-3400 (slice VG's, already on main), D-3410 in number order.
- **52a638f4, hidden view commands:**
  - `PHONE_VIEW_HIDDEN = ['display.', 'group.']` is checked in `phoneHidden` after the exceptions. `PHONE_HIDDEN_COMMANDS` is unchanged, so the existing AND-2 and AND-3 tests that pin it hold.
  - The prefixes hide only the view-write commands `display.*` and `group.*` (`shell/commands.ts`), as D-3385 requires.
  - The contract documents the separate list (`docs/contracts/android-views.md` §6).
- **c0c605d6, archive:** the slice entry is in `docs/archive/slices.md` and the plan is in `docs/archive/plans/and-7-phone-views-plan.md`.
- **7fe543c3, the real-Android test (D-3410):**
  - The test collates only the locale-dependent pairs (Cizí/Čarovná, Šest/Sto), with the rule of `app/ui/src/i18n/collate.ts`. The rest of R193's order stays fixed.
  - It is not weaker: a code-point sort would still fail it. The criterion is unchanged.

## Trailers on changed existing AC tests

- `app/webkit/phone_views.ac.test.ts` (AC-38, AC-50; 43ea6346) is covered by D-3399.
- `app/e2e-android/android_phone_views.ac.test.ts` (57f4e5b3, 7fe543c3) and `app/src-tauri/tests/ac_phone_view_sort.rs` (8fbd62ca) are covered by D-3399 and D-3410.
- The push gate's `ac-test-protection` check passed.

## Findings (all minor)

- **Stale review base:** `review-prep`'s base was a stale local `main`, so the diff also held slice VG, which is already merged and reviewed. The real AND-7 range is 61611a69..HEAD.
- **Change-log version:** AND-7's change-log row uses BRD v1.499. The unmerged slice GS worktree also claims v1.499, so whichever merges second renumbers its version. Resolved on the rebase onto slice GS: GS kept v1.499 and AND-7 took v1.500.
- **AC numbering gaps:** the "adds to AC-1…AC-n" headings in `docs/acceptance/android-views.md` don't explain the skipped AC numbers. Duplicates are ruled out by `ac-ids`.
- **Slice entry:** it named neither D-3410 nor this review. Fixed.

## Rules, privacy, scope

- **Data safety:** the phone's sort is machine-local (`ui-state.json` `phoneViewSort`, FR-STO-07). Vault writes are zero (AC-73, AC-57, and AC-27 on the device). A sort equal to the saved one removes the key.
- **Format and platform rules:** sort keys are compared in NFC. There are no network calls and no desktop-only APIs in the core.
- **Privacy:** fixture titles are synthetic, and nothing comes from `test exports/`.

## AC coverage

| Requirement | ACs |
|---|---|
| FR-QRY-05 | AC-59…AC-62 |
| FR-TAG-06 | AC-15 |
| FR-TYP-09 | AC-43, AC-44 |
| FR-QRY-07 | AC-52…AC-57 |
| FR-QRY-06 | AC-31 |
| FR-QRY-09 | AC-12 |
| FR-STO-07 | AC-26; AC-27 (LA, passed on the emulator) |
| FR-SYN-06 | AC-73 |
| FR-UX-03 | AC-74 |
| FR-UX-08 | AC-49 |
| FR-UX-05 | AC-43 |
| NFR-OTH-02 | AC-40 |

Each has an automated test named after it. The existing FR-TYP-09 AC-38 and FR-QRY-05 AC-50 were changed under D-3399.

The flaky WebKit `fr_ux_03_ac58` is not touched by AND-7 and fails on main too, so it does not block.
