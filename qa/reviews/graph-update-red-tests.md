# Red-test review: FR-GRP-01 AC-106 (D-3594)

`test-reviewer`, 2026-12-25, before the red commit 84759127. Verdict: fix first. Outcomes:

| # | Finding | Outcome |
| --- | --- | --- |
| 1 | The "update before loading" tests sent the update after the loading state was due | Fixed: write and choice are timed inside the page; a build that hides the loading state for every live update fails them (checked) |
| 2 | No phone test for point 2 | Added: `…_phone_*_tap` |
| 3 | Point 4's tests pass before the build | Right: they and the tap tests came with the build commit f50045c7, not the red one |
| 4 | No upper limit for the start of the loading state | Not taken: a limit the AC doesn't state fails on a busy machine; the tests still need it before the answer |
| 5 | The preview was checked only after the update | Fixed, with a slower answer for more room |
| 6 | The vault's point 4 uses a type filter | The AC says so now |
| 7 | A canvas with `visibility: hidden` would count | Fixed |

On the old app 29 of 48 runs failed; the 19 others were point 4 and taps.
