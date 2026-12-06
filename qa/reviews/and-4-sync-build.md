# QA review: slice AND-4 (built-in Google Drive sync on Android)

- Branch `claude/and-4-drive-sync`, head `9377b61a` (tree `be868f0b`). Verify: **pass** (push gate, 2026-12-06).
- Reviewer: `qa-reviewer` agent, 2026-12-06 (read-only; saved here by the lead). Sources: `.verify/review/diff.patch`,
  ACs `docs/acceptance/android-sync.md` (RA20…RA27), contract `docs/contracts/android-sync.md` (incl. §21, §22), BRD
  D-2784…D-2791, `docs/test-strategy.md`, the changed files in full.
- Verdict: **NOT READY** (1 blocker, 4 should-fix, 6 nits). No data loss reproduced; finding 1 is a race found by reading.

## What holds

- **Engine safety.** Local writes are staged temp files plus `commit_staged` with a base check under the vault lock; with
  no base a commit never replaces an existing name. Local deletes use `delete_checked` against the record's version.
  Drive is only trashed, never deleted. The journal is append-and-fsync; the cursor is saved only when a run settles; cut
  runs replay idempotently. A lost state rebuilds by comparing both sides and never deletes (D16, D17). Upload records
  hold the hash of the bytes sent (FR-SYN-03 AC-46); a refused download becomes D5 in the same run.
- **Network.** `tegg-sync` has no HTTP, TLS or socket crate. `allowed_url` runs before any client (`transport.rs`): https
  only, no user info, no port, exact host, no IP literal. No redirects, no proxy; a resumable upload's `Location` is
  re-checked. `INTERNET` only in the release overlay; revocation hosts per D-2757.
- **Token and client ID.** Refresh token AES-GCM under a non-exportable Keystore key; `tokenGet`/`tokenPut` not granted to
  the WebView; access token in memory only; Custom Tab with PKCE and a `state` check. Client ID compiled in only under
  `android + preview`; none tracked.
- **Machine-local state.** `files/sync/<key>/` and `files/synced/<name>/`; backups exclude the `file` domain.
  `remove_private_vault` refuses anything not directly under `synced/` with `.tegg/vault.yml`.
- **AC coverage:** complete (below).

## Findings

1. **[blocker] `Remove from this phone` doesn't wait for a run in progress; it can mass-trash Drive** (NFR-REL-02,
   FR-SYN-20 AC-3, FR-SET-01 AC-16; T1 class). `sync_remove_vault` (`app/src-tauri/src/mobilesync.rs`) calls `detach`,
   which only sends `Msg::Stop`, then closes the vault and runs `remove_private_vault`. A run already in `run_once` holds
   its own `Arc<Core>`; `go()` waits for the change list before scanning the phone (`engine/exec.rs`). If `remove_dir_all`
   is part way through when the scan runs, every removed recorded file is D6 (`engine/plan.rs`) and is trashed on Drive;
   the Mac's Drive client then deletes them on the Mac. The run and the fetch thread also re-create folders under
   `synced/<name>/`. *Fix:* `Engine::retire()` takes `run_lock`, waits for the current run or fetch, and makes later
   `run`/`fetch` return `NotPaired`; call it after `detach`, before `remove_private_vault`. *Test:* L4s, a hook at
   `HookPoint::Planned` removes the vault mid-run; zero trashes. *Owner point A:* a mass-trash brake per run.
2. **[should-fix] A first run cut short can leave sync stuck** (FR-VLT-01 AC-31, D14). After a failed first run the
   half-downloaded vault opens; until `first_run_done`, D14 is skipped (`plan.rs`: `if can_down && upload_ok`), so that
   Drive file never gets a record and the completion check (`exec.rs`) is never met: nothing uploads, runs settle as
   `Up to date`. Trigger: today's daily note made on the Mac and, before it downloads, on the phone. *Owner point B:* D14
   still writes Drive's version as a local conflict copy while writes are off, or a copy counts as down. L4s case in
   `fr_vlt_01_ac31`.
3. **[should-fix] The pending count fails open** (FR-SET-01 AC-16, D-2728). `scan::pending` returns 0 when the local
   listing fails; `sync_remove_vault` trusts it. *Fix:* `pending` returns `Result`; removal is refused on error.
4. **[should-fix] A file whose `stat` fails counts as deleted on the phone** (FR-SYN-20 AC-3, NFR-REL-02). `local_files`
   skips it (`scan.rs`), so an unchanged recorded file is D6 and trashed on Drive, then re-uploaded under a new id.
   *Fix:* an I/O error from `stat` stops the run (`io_stop`), as a listing error does.
5. **[should-fix] Six tests quarantined against a budget of ≤ 3, including T1** (`docs/test-strategy.md` §8.4). #189 adds
   `fr_his_04_ac8` (restore is T1; its L4 tests in `crates/tegg-jobs/tests/ac_restore.rs` still run); the others are
   #157 ×2, #161, #167 (`fr_syn_03_ac26`, T1), #187. *Owner point C:* a date to fix or un-quarantine.
6. [nit] Recovery copies of unsaved edits are deleted on `Remove` without being counted (FR-EDT-08). *Owner point D.*
7. [nit] Downloads aren't checked against Drive's `md5Checksum` before `commit_staged` (`exec.rs`, `drive/remote.rs`);
   a short body is fixed by the next run but sits on the phone until then.
8. [nit] `oauthConfig` (`app/scripts/release-plan.mjs`) doesn't check mode 600 and doesn't resolve symlinks in its
   "inside the repository" test (AR-08 AC-8).
9. [nit] The review diff used a stale local `main`; update it before `./verify merge`.
10. [nit] CLAUDE.md's Status names AND-4 only up to D-2784; add D-2785…D-2791 and this review.
11. [nit] Six of D-2791's eight bug fixes have no `bug_` test (TS-D2); the failing LA AC tests that caught them act as
    their regression tests. Recorded, acceptable.

Observations: D-2789 loosens two assertions (owner-approved). No `.only`, skips or `toBeTruthy()` in AND-4's tests.
Privacy clean: only `test@example.invalid`, `ya29.TEST-ACCESS`, `1//TEST-REFRESH`.

## Owner points

- **A.** A mass-trash brake per run (threshold, and what the phone shows).
- **B.** D14 during an unfinished first run: a local conflict copy, or "a copy counts as down".
- **C.** The quarantine plan for #157, #161, #167, #187, #189.
- **D.** Recovery copies and `Remove from this phone`.

## AC coverage of touched requirements

- FR-SYN-20 AC-1…AC-12, AC-15: `crates/tegg-sync/tests/ac_engine.rs`, L1d parts in `ac_drive.rs`; AC-4 also
  `phone_sync_reload`; AC-11 also `phone_sync_settings`; AC-12, AC-15 also `phone_sync_status`. AC-13: `ac_sched.rs`,
  `ac_engine.rs`, `phone_sync_settings`, `apk_check_sync`, `nightly_android_sync`. AC-14: `ac_engine_prop.rs`.
- FR-SYN-21 AC-1: `ac_android_sync.rs`, `phone_sync_settings`, `android_sync` (LA); AC-2: `android_sync` (LA).
- FR-VLT-01 AC-30, AC-32: `phone_sync_setup`, LA; AC-31: `ac_engine.rs`, LA. FR-VLT-03 AC-6: `ac_engine.rs`; AC-7:
  `phone_sync_media`, LA. FR-ATT-01 AC-18: `phone_sync_media`, `app/test/android_sync`.
- FR-SYN-02 AC-18: `ac_engine.rs`, `ac_static.rs`; AC-19: `ac_engine.rs`, `nightly_android_sync`. FR-SYN-03 AC-46…AC-48:
  `ac_engine.rs` (AC-47 also `phone_sync_conflicts`). FR-SYN-04 AC-17…AC-19: `ac_engine.rs`, `ac_sync_copies.rs`,
  `ac_sync_settings_copy.rs`, `phone_sync_conflicts`, `app/test/android_sync`. FR-SYN-06 AC-60: `ac_engine.rs`; AC-61:
  LA. FR-SYN-07 AC-4: `ac_engine.rs`, `phone_sync_quality`, LA.
- FR-FMT-07 AC-42, FR-FMT-12 AC-20, FR-STO-07 AC-18, AR-04 AC-5, AC-6, AR-03 AC-16: `ac_engine.rs`, `ac_drive.rs`,
  `ac_static.rs`, LA.
- NFR-SEC-01 AC-6…AC-8: `apk_check_sync`, `ac_drive.rs`, `ac_android_network.rs`, `phone_sync_quality`, LA. AR-08 AC-8,
  AC-9: `release_plan_oauth`, `apk_check_sync`, `oauth-id-check`, LA.
- FR-SET-01 AC-15, AC-16; FR-UX-07 AC-19; FR-UX-03 AC-63; FR-UX-08 AC-32; FR-UX-05 AC-32; NFR-OTH-02 AC-30: the
  `phone_sync_*` files, `app/test/android_sync`, LA. NFR-PERF-08 AC-3: `nightly_android_sync`.
- FR-UX-01 AC-11: manual (`qa/manual/and-4.md`, not yet written).
