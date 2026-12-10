<!-- Saved by the lead from the read-only `qa-reviewer` agent's report, 2026-12-10. -->

## Follow-up before merge (2026-12-10, owner: "fix now then merge")

- Nightly NFR-PERF-11 AC-5: the test now launches on `note/<centre>`, opens the graph with `phone.graph` and sets depth 2 before Back (D-3033); `AC-Test-Change` approved by the owner.
- The BRD v1.380 row reads v1.376…v1.379; D-3038 names issue #207, as does the quarantine comment in `app/webkit/outline.ac.test.ts`.
- `docs/acceptance/android-graph.md`: the test-files table names the built files; the contract line is updated.
- CLAUDE.md Status has the AND-5a entry; `qa/manual/and-5.md` holds FR-UX-01 AC-12, OC-15, OC-16 (not yet run).
- Still open: LA on the emulator (nightly and milestone), the owner checks.

# QA review: claude/and-5-android-graph-8f5b23 (slice AND-5a, the local graph on Android)
Head: 5c511d5a8a702fc2bb28da70403fc25a37acf46d  Tree: 92fe9fbb38e9712899783e018a8eb7c0d2d2bd7d  Verify: pass (92fe9fbb38e9712899783e018a8eb7c0d2d2bd7d)
Verdict: **ready with notes**

`context.md` records a passing `./verify push` on exactly the head tree. I had read-only file tools and no git, so I couldn't read commit messages. The push gate passed its `ac-test-protection`, `fixtures` and red-first checks over the range (CONTRACT §4.3, §5.2), so every changed AC test file has an `AC-Test-Change: …; approved-by: owner` trailer, the changed fixture README has a `Fixture-Change:` trailer, and every added AC test file passed `check-red` or carries `Red-First-Exempt`. Each changed test also names its decision in code comments (D-3029, D-3036 BP-n, D-3037, D-3038). I did not check the trailer wording itself.

## Blocking findings
None.

## Non-blocking findings

- **[major] `app/e2e-android/nightly_android_graph.ac.test.ts:764-781`: the NFR-PERF-11 AC-5 test can't work as written.**
  - It launches on `TEGG_ROUTE: graph/${centre}`, so the history holds only the graph route.
  - The first `KEYCODE_BACK` (line 769) then has no earlier entry. Per RA12 row 4 the app moves to the background and the route stays `graph/<centre>`, so `title` reads `Graph`.
  - Every later tap on `phone.graph` happens on a graph route, which does nothing (D-3004): no `graph-request`/`graph-ready` pair, `durations[0]` is undefined, and the run fails.
  - D-3033 says each run is "`Graph` on the centre's note". Fix: launch on `note/${centre}`, open the graph and set depth 2, then Back. It's a one-line change; I recommend it before merge. Nightly LA is not part of the push gate, which is why nothing caught it.
- **[major] LA not run (no emulator).** LA runs nightly and at milestones (test-strategy §2, TS-LA), so this isn't a merge gate. But AND-2…AND-4 each needed LA fixes after their first emulator run, so expect some here. Unverified on a device:
  - system bars around the graph page (FR-UX-04 AC-13);
  - cold starts and `last-note.json` in real private storage, and the core following a rename by `id` on Android (FR-GRP-01 AC-58, AC-59, AC-61, FR-GRP-02 AC-42, FR-GRP-07 AC-7);
  - the real `input tap`/`swipe` path, the CDP two-finger pinch (D-3031) and the raw `send` harness (FR-GRP-01 AC-63);
  - the `.tegg/graph.yml` bytes on the device and no `graph_presets_apply` in the IPC log (FR-GRP-02 AC-43);
  - system Back and the edge gesture through the graph (FR-NAV-03 AC-20, FR-GRP-06 AC-15);
  - `uiautomator dump` names and `clickable` for `role="button"` nodes, D-3032 (FR-UX-08 AC-39, plus the changed AC-28 and AC-29 of android-phone);
  - device positive and negative controls (AR-03 AC-17, AR-03 AC-10 as changed);
  - `ui-state.json` via `run-as` (FR-STO-07 AC-20);
  - the sync-app redraw (FR-SYN-03 AC-49), the device write tour (FR-SYN-06 AC-65) and the perf bound (NFR-PERF-11 AC-5).
  
  XC compiled in the gate. The host tests (`app/src-tauri/tests/ac_android_graph.rs`, `ac_android_commands.rs`) and the core test (`crates/tegg-core/tests/ac_android_graph.rs`) passed.
- **[minor] Manual checks not started.** `qa/manual/and-5.md` doesn't exist. FR-UX-01 AC-12 [manual], OC-15 and OC-16 are still open.
- **[minor] D-3038 quarantine of `app/webkit/outline.ac.test.ts:198`.** test-strategy §8.4 requires an issue for a quarantined test; D-3038 only says "a separate task", so confirm an issue is filed. Only 1 test is quarantined (limit ≤ 3). FR-EDT-11 AC-8 isn't T1. It's outside AND-5a's scope but decided by the owner.
- **[minor] `docs/Business Requirements.md:7180` (v1.380 row) says "v1.374…v1.379 are left for other branches".** v1.374 and v1.375 are already used (D-2905, D-2910); it should read v1.376…v1.379. Otherwise the BRD merge is clean: v1.370…v1.375 and D-2900…D-2905, D-2910 are kept, and D-3000…D-3038 and v1.380…v1.386 each appear once.
- **[minor] Stale lines in `docs/acceptance/android-graph.md`.**
  - The "Test files" table (line 391-392) still puts the `cap: 60` sets in `ac_graph_gr.rs` and AR-03 AC-17's host part in `ac_android_commands.rs`. D-3035 RT-6 moved them to `crates/tegg-index/tests/ac_graph_phone.rs` and `app/src-tauri/tests/ac_android_graph.rs`.
  - "Still to do: Contract" (line 463-464) is out of date: the contract exists.
- **[minor] CLAUDE.md "Status" has no AND-5a entry** (ACs, contract, D-3000…D-3038, BRD v1.380…v1.386), unlike earlier slices.
- **[minor] `app/ui/src/App.tsx:1717-1718`.** The `today` → today's daily route mapping in `land()` applies on the desktop too. It only fires for the test hook (`landingOverride` is only ever set to `note/…`), so there's no user-visible desktop change. D-3036 BP-13 keeps it.
- **[note] `app/ui/src/graph/PresetControl.tsx:160-174`.** `actionsRef` still exposes save/update/rename/delete without checking `p.readOnly`. They can't be reached on the phone: the ids are in `PHONE_HIDDEN_COMMANDS`, the menu entries are cut, and `graph_presets_apply` is refused by the Android capability and `ANDROID_EXCLUDED`. Fine as it is.

## Rule checks (CLAUDE.md 1–13, test strategy)
- **No vault writes (FR-SYN-06), machine-local state (FR-STO-07):** pass.
  - `Core::record_last_note` writes `last-note.json` through `tegg_vault::write_local_file` into `vault.local_dir()`, beside `last-opened.json`, and only when the content changes (`crates/tegg-core/src/lib.rs:6637-6650` of the diff).
  - The graph's view state goes through `ui_state_set` under `graph.full`. No camera, selection or sheet state is stored.
  - The core test asserts no `last-note.json` under the vault and an unchanged snapshot.
  - `android_last_note_*` are listed as private-storage commands in `phone-writes.ts` and the fake core.
- **No network (NFR-SEC-01):** pass; no new network code.
- **NFC (FR-FMT-12):** pass. Paths are normalized in the core, the IPC client, the routes and the command ids; there's an NFD input test.
- **AR-03, command sets:** pass. Group O is now `graph_presets_apply`, `graph_among`, `index_related`, `trash_delete`, `trash_empty`, as decided (`ipc/android.ts`, `commands.rs`, `android.json`, host test). `ANDROID_ONLY` gains `android_last_note_get` and `android_last_note_set` (D-3030). `graph_among` and `graph_presets_apply` keep `#[cfg(desktop)]` inside `shellg1.rs` and `shellg3.rs`, and the module-level cfg was removed.
- **Desktop unchanged:** pass.
  - `useGraphQuery` is a straight extraction of GraphPage's request lifecycle.
  - The new GraphCanvas, GraphFilters and PresetControl props are opt-in and keep the desktop defaults (`img` role, `graph.*` ids, mouse input).
  - The `parseRoute` change only applies where there's no `window`.
  - The L5 desktop suites passed in the gate.
- **Strings externalized:** pass. All RA30 keys and the subtitle keys are in `catalog.ts`; the subtitle keys come from contract §12/§20.
- **Light and dark:** pass. `phone.css` has no literal colours (the only hex values are in the design boards); FR-UX-05 AC-36 covers L1 tokens and L5p axe checks.
- **Fixtures:** pass. The new overlay `tests/fixtures/vaults/graph-second/Pages/Rozcestí.md` is synthetic and Czech (D-3036 BP-8); the README row was updated.
- **Privacy:** no real data and nothing from `test exports/`.
- **Test quality:** no `.only`, `.skip` or `fixme` in the new files. Chromium-only checks are those decided (pinch, RT-13).
  - The two loosened assertions are both covered by decisions: `ac_android_sync.rs`'s sync run is contiguous rather than last (BP-10), and FR-GRP-03 AC-12's 50 % case checks the nearest mark (D-3037).

## AC coverage of touched requirements (36 criteria: 35 automated, 1 manual)
- FR-UX-04 AC-12: `fr_ux_04_ac12_five_item_bottom_bar` (L5p)
- FR-UX-04 AC-13: `fr_ux_04_ac13_graph_page_frame` (L5p; LA unrun)
- FR-UX-04 AC-14: `fr_ux_04_ac14_touch_targets_in_the_graph`
- FR-GRP-01 AC-57: `fr_grp_01_ac57_…` (L5p; LA unrun)
- FR-GRP-01 AC-58: L1 + L5p `fr_grp_01_ac58_…`; core L4 `fr_grp_01_ac58_last_note_kept_by_the_core`; LA unrun
- FR-GRP-01 AC-59: `fr_grp_01_ac59_…` (L5p; LA unrun)
- FR-GRP-01 AC-60: `fr_grp_01_ac60_…`
- FR-GRP-01 AC-61: `fr_grp_01_ac61_…` (L5p; LA unrun)
- FR-GRP-01 AC-62: L5p `fr_grp_01_ac62_sixty_most_connected_with_a_banner`; L4 `fr_grp_01_ac62_sixty_most_connected_with_cap_60` (Red-First-Exempt, RT-7)
- FR-GRP-01 AC-63: L1 + L5p `fr_grp_01_ac63_…` (LA unrun)
- FR-GRP-01 AC-64: L1 + L5p `fr_grp_01_ac64_…`
- FR-GRP-01 AC-65: `fr_grp_01_ac65_…`
- FR-GRP-01 AC-66: `fr_grp_01_ac66_…`
- FR-GRP-02 AC-42: `fr_grp_02_ac42_…` (L5p; LA unrun)
- FR-GRP-02 AC-43: `fr_grp_02_ac43_…` (L5p; LA unrun)
- FR-GRP-03 AC-11: `fr_grp_03_ac11_…`
- FR-GRP-03 AC-12: L1 + L5p `fr_grp_03_ac12_…`
- FR-GRP-03 AC-13: `fr_grp_03_ac13_…`
- FR-GRP-05 AC-12: `fr_grp_05_ac12_…`
- FR-GRP-06 AC-13: L1 + L5p `fr_grp_06_ac13_…`
- FR-GRP-06 AC-14: `fr_grp_06_ac14_…`
- FR-GRP-06 AC-15: `fr_grp_06_ac15_…` (L5p; LA unrun)
- FR-GRP-06 AC-16: `fr_grp_06_ac16_…`
- FR-GRP-07 AC-7: `fr_grp_07_ac7_…` (L5p; LA unrun)
- FR-NAV-03 AC-20: `fr_nav_03_ac20_…` (L5p; LA unrun)
- FR-UX-03 AC-67: L1 + L5p `fr_ux_03_ac67_…`
- AR-03 AC-17: L1 TS, host Rust (`ac_android_graph.rs`) + L5p `ar_03_ac17_…` (LA unrun)
- FR-UX-08 AC-39: `fr_ux_08_ac39_…` (L5p; LA unrun)
- FR-UX-08 AC-40: `fr_ux_08_ac40_…`
- FR-UX-05 AC-36: L1 + L5p `fr_ux_05_ac36_…`
- NFR-OTH-02 AC-34: L1 + L5p `nfr_oth_02_ac34_…`
- FR-SYN-06 AC-65: L5p + LA `fr_syn_06_ac65_…` (LA unrun)
- FR-STO-07 AC-20: L5p + LA `fr_sto_07_ac20_…` (LA unrun)
- FR-SYN-03 AC-49: LA `fr_syn_03_ac49_…` (unrun)
- NFR-PERF-11 AC-5: LA nightly `nightly_nfr_perf_11_ac5_graph_on_the_emulator` (unrun; defective, see the first finding)
- FR-UX-01 AC-12: manual, not yet recorded (`qa/manual/and-5.md` missing)

The earlier criteria AND-5a changes (D-3029 table) are all updated in the tests:
- android-phone L1/L5p/LA FR-UX-04 AC-1, AC-2, AC-3, AC-5, AC-6, FR-UX-03 AC-58, AR-03 AC-13, FR-UX-08 AC-28, AC-29;
- android-edit FR-UX-03 AC-60 and AR-03 AC-15;
- android-shell AR-03 AC-9 and AC-10;
- android_platform RA2 group O and ONLY.

Files referenced:
- /Users/mikhail/Claude/Tegg notes/.claude/worktrees/and-5-android-graph-8f5b23/app/e2e-android/nightly_android_graph.ac.test.ts
- /Users/mikhail/Claude/Tegg notes/.claude/worktrees/and-5-android-graph-8f5b23/docs/acceptance/android-graph.md
- /Users/mikhail/Claude/Tegg notes/.claude/worktrees/and-5-android-graph-8f5b23/docs/Business Requirements.md
- /Users/mikhail/Claude/Tegg notes/.claude/worktrees/and-5-android-graph-8f5b23/app/webkit/outline.ac.test.ts
- /Users/mikhail/Claude/Tegg notes/.claude/worktrees/and-5-android-graph-8f5b23/app/ui/src/App.tsx
- /Users/mikhail/Claude/Tegg notes/.claude/worktrees/and-5-android-graph-8f5b23/app/ui/src/graph/PresetControl.tsx
- /Users/mikhail/Claude/Tegg notes/.claude/worktrees/and-5-android-graph-8f5b23/crates/tegg-core/src/lib.rs
