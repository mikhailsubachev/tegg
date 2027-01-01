# QA record: removing vaults from the vault list (D-3609, FR-VLT-01 AC-36…AC-44)

Branch `claude/project-thread-5mf5tm`, 2027-01-01.

## Red tests (TS-I8)

Written by `test-author` from the criteria and the contract, reviewed by `test-reviewer` before the red commit `8bc96f0`. Four fixes were applied: two checks that could pass or fail by timing read the list with a wait, the refusal in AC-43 is closed before the menu is opened, and the chooser part of AC-43 starts with an earlier removal.

## QA review of the build (`qa-reviewer`, by reading)

| # | Finding | What was done |
|---|---|---|
| 1 | Blocker: the vault's folder was deleted file by file before its sync state, so a removal cut short could open again with files missing, and a sync would trash those notes on Drive. The same order was in `Remove from this phone` (D-2728) since it was built | Fixed for both: one rename out of `synced/`, then the state, the files last; finished at the next start (`syncremove.rs`, tests `bug_3609_…`) |
| 2 | No gate result | See below |
| 3 | A second `Remove` while the first waits said that nothing was removed | The × is off meanwhile; a vault that isn't there any more reloads the list |
| 4 | Quick clicks lost or misplaced `Undo`; a removal that ended after the menu closed left its line | Fixed; `bug_3609_fr_vlt_01_quick_clicks_in_the_vault_list.test.ts` |
| 5 | No record of the red-test review | This file |
| 6 | With `path`, another vault opened meanwhile could be removed | Refused with `CantCheck` |
| 7 | The caller's spelling of the path was used | The list's own spelling is used |
| 8 | A vault that is being opened could leave the list | `vault_recent_remove` waits for the phone's start gate |
| 9 | The focus was lost after quick removals, after the question and on the chooser | Fixed |
| – | Not traced: a rename still running in the closed vault | Refused with `CantCheck` while its journal is there |

## Not run

The push gate (it can't pass in the cloud container), the real-app test `app/e2e/vault_remove.ac.test.ts`, and a real phone: the removal commands themselves (`remove_closed`, the start gate) run on Android only and have no automated test beyond the parts compiled on every target.
