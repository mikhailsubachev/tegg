# Archive

Documents a task rarely needs, kept out of the files every session loads (D-3345). Nothing here is obsolete: archived decisions are still in force. Don't read these files whole; search them.

| What | Where |
| --- | --- |
| Decisions older than the BRD's §3 | `decisions/D-<from>-<to>.md`, 500 numbers per file |
| Older BRD versions | `brd-changelog.md` |
| Resolved questions (OQ-…) | `resolved-questions.md` |
| Built slices and feedback rounds: their ACs, contract, plan, decisions, red-test commits | `slices.md` |
| Plans of built slices | `plans/`; `slices.md` names each slice's plan |
| Preview build notes of MS3 | `previews/` |

## How to find something

```sh
grep -rn "^| D-1234 " "docs/Business Requirements.md" docs/archive/decisions/   # a decision
grep -n "^| v1.230 " "docs/Business Requirements.md" docs/archive/brd-changelog.md   # a BRD version
grep -n "^| OQ-12 " docs/archive/resolved-questions.md                           # a resolved question
grep -n "Slice Q3" docs/archive/slices.md | cut -c1-300                          # a slice
```

## Rules

- **Decisions and change-log rows** are moved by `node tools/brd-archive.mjs` (it keeps the newest 150 decisions and 20 versions in the BRD). Run it when the BRD's §3 passes about 300 rows, and commit the result on its own, so the move is easy to merge.
- **A slice** gets one entry in `slices.md` when it is released, and its plan moves from `docs/plans/` to `plans/` with `git mv`.
- **Not archived:** acceptance criteria (`docs/acceptance/`), contracts (`docs/contracts/`) and feedback files (`docs/feedback/`). They describe the built app, and tests and code comments name them by path.
- A path written as `docs/plans/<name>.md` in an old commit message, a fixture README or a test now means `docs/archive/plans/<name>.md`.
- A branch that edited a row which has since moved here gets a merge conflict in the BRD: keep main's side and make the edit in the archive file.
