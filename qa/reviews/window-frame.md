# QA record: the Mac window's size and position (D-3618, FR-UX-02 AC-27…AC-30)

Branch `claude/project-thread-yyurnn`, 2027-01-02.

## Red tests (TS-I8)

Written by `test-author` from the criteria and the contract, reviewed by `test-reviewer` before the red commit `9a96a30`. Three fixes were applied: the `save` checks fail as assertions, the quit helper lets the exit code decide, and the default frame is checked against the work area only, as §12.7 says.

## QA review of the build (`qa-reviewer`, by reading)

| # | Finding | What was done |
|---|---|---|
| 1 | No gate result | The full gate runs on the Mac before the release (owner's rule, 2027-01-02) |
| 2 | No record of the red-test review | This file |
| 3 | The real-app tests haven't been run | See below |
| 4 | The owner hasn't confirmed the details of D-3618; the fitted frame replaces the stored one | The second point is now in D-3618; the details are in the pull request |
| 5 | If macOS fails to enter full screen, tao may keep saying full screen, and nothing is stored until the next exit from it or a relaunch | Left: rare, in the library, only the frame is lost |
| 6 | A title bar under the menu bar is pushed down by macOS | Left: a window can hardly be left there |

No defect was found in the code.

## Run in the cloud container

The 11 tests of `ac_window_frame.rs` pass. The app's other Rust tests: 7 fail, the same 7 as on main there. A Linux build in a virtual display, moved to 90, 70 and resized to 1000 × 700, then killed, came back with that frame twice. Real-app tests (`app/e2e/window_frame.ac.test.ts`): type-checked, not run yet; they need the Mac.
