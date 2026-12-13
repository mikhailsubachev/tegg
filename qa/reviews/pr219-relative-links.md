# QA review: PR 219 (relative links, slice SM documents)

Reviewed at 9522af0c by the `qa-reviewer` agent, 2026-12-13, by reading the code. Decision: D-3168.

| # | Severity | Finding | Outcome |
|---|---|---|---|
| 1 | major | A rename or move missed a Markdown link with `#…` (`[a](./Alfa.md#Úvod)`) | fixed; red test first |
| 2 | owner | Google Docs fixtures held a file name, a note ID and a pasted image's name from the owner's test vault | replaced with synthetic ones |
| 3 | minor | Broken links grouped `./X.md` from different folders, and one trashed target hid the others | fixed; red test first |
| 4 | minor | `![[./photo.png]]` broke when its note moved | fixed; red test first |
| 5, 7 | minor | Creating from a broken relative link; invalid `%`; a trailing slash | for the SM-1 build: contract §10 |
| 6 | minor | The UI tests' graph fake had no rule for `./` and `../` | fixed |
| 8 | minor | Contract §0, the plan and the dialect didn't match the code | fixed |
| 9 | minor | The first fix and its tests are one commit | the tests of 1, 3 and 4 are committed before their fix |

Regression tests: `packages/doc/test/bug_pr219_relative_links_with_fragments.test.ts`, `crates/tegg-core/tests/bug_pr219_fr_lnk_04_broken_relative_links.rs`.
