# QA review: claude/android-drive-folders-placeholders

Head: 5993dcd595b3d71b99b8f324a3375d3f3dc94484  Tree: 88ec06b6eed8cbb7daee370bb2f8164f0b62a60f
Verdict: not ready (reviewer, 2026-12-08). Every finding is resolved below (D-2823, BRD v1.361).

Scope:
- D-2818…D-2822 (BRD v1.359, v1.360), ACs `docs/acceptance/android-sync.md` FR-VLT-03 AC-8…AC-10, contract
  `docs/contracts/android-sync.md` §25.
- D-2821 (Computers in the chooser) is documented only, with owner check OC-5. There is no product code for it, as
  intended.

## Findings

- [blocker] The last push gate passed on tree `f17e9bf8`, not on HEAD's `88ec06b6`, because the AC-9 L5p test came
  after it.
  - **Resolved:** `./verify merge` was already running on HEAD when the review was written, and reported
    `READY (tree 88ec06b6…)`. It runs again on the final HEAD before merging.
- [major] `crates/tegg-sync/src/engine/scan.rs` A state without `stub-files.json` (every pairing made by 0.11.1) walks
  Drive once. A walk is authoritative, so this is a T1 path, and no test covered it.
  - **Resolved:** `crates/tegg-sync/tests/stub_files_walk.rs`,
    `d2822_a_state_without_stub_files_walks_once_and_changes_nothing`. It checks that the walk makes no transfer, leaves
    the phone and Drive unchanged, holds nothing, finds the stubs and writes `stub-files.json`, and that the next run
    reads the change list without walking.
- [minor] `crates/tegg-sync/src/engine/exec.rs` An upload-only run on an old state walked Drive but didn't save
  `stub_files`, so every upload-only run walked again. Contract §25.3 also said an upload-only run "doesn't list Drive".
  - **Resolved:** a run whose state has no stub files saves what its walk found, upload-only too
    (`d2822_an_upload_only_run_on_an_old_state_walks_once_and_saves_the_stubs`, red before the fix). §25.3 is
    reworded.
  - A failed `stub-files.json` write still means the next run walks again. That costs time only, and is accepted.
- [minor] Two stub cases were untested: a stub renamed in place to its note under the same ID, and a stub whose folder
  is moved or trashed.
  - **Resolved:** `d2822_stub_renamed_in_place_and_stub_folder_moved`.
- [minor] `crates/tegg-vault/src/lib.rs` `placeholder_note` had taken `vault_key`'s doc comment.
  - **Resolved:** the comment is back above `vault_key`.
- [minor] The review bundle was stale: the local `main` was behind, and the merge-base was `130aaff7`.
  - **Resolved:** `./verify review-prep --base origin/main`.

## Checked and fine (reviewer)

- **T1:** `place()` drops every stub as `Ignored`. Stubs in `stub_files` never become transfers or records (RA20). A
  change-list entry overrides a remembered stub, and files in unreachable folders are dropped.
- **Crash order:** `stub-files.json` is saved before the snapshot. A crash in between replays the change list over a
  superset of stubs, which is harmless.
- **D-112:** indexing still excludes every placeholder. D-1936's migration still reads `placeholders()`.
- **Mac:** the banner counts notes only (D-2818), and `LocalFs::is_on_demand` is `false`. The Mac keeps
  `banner.placeholders`.
- **Phone:** the banner and Settings › Sync use `banner.placeholdersPhone`. `icloudStubs` is 0 for shared-storage vaults.
- **Test-first:** stubs 05392786, then red tests e0ae788c, then the fix 6c932636. The AC-9 L5p test 5993dcd5 has an
  `AC-Test-Change` trailer.
- **Strings:** externalized (NFR-OTH-02).
- **Rules:** the state files are machine-local (rule 12), there are no new network calls in product code (rule 11),
  the core is platform-neutral (rule 13), and paths are compared in NFC (rule 9).
- **Privacy:** synthetic fixtures only.

## AC coverage of touched requirements

- FR-VLT-03 AC-8: `fr_vlt_03_ac8_banner_counts_notes_only` (L4 `ac_sync_banner.rs`; L5p `phone_sync_banner.ac.test.ts`)
- FR-VLT-03 AC-9: `fr_vlt_03_ac9_drive_only_files_are_not_online_only` (L4s `ac_engine_stubs.rs`; L5p
  `phone_sync_media.ac.test.ts`)
- FR-VLT-03 AC-10: `fr_vlt_03_ac10_icloud_stubs_on_drive` (L4s `ac_engine_stubs.rs`; L5p `phone_sync_banner.ac.test.ts`,
  `…_after_a_restart`, `…_shared_storage`)
- D-2822 build point: `stub_files_walk.rs` (three tests)
- FR-VLT-01 / D-2821: not built; waits for OC-5
