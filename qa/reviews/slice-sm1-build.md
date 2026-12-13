# QA review: slice SM-1, reading standard Markdown (build)

Reviewed 2026-12-13 by the `qa-reviewer` agent on the uncommitted build on top of af4312df. First verdict: **not ready** (1 blocker, 3 major). All findings are fixed below or answered. Regression tests: `packages/doc/test/bug_sm1_review.test.ts`, `packages/editor/test/bug_sm1_labels.test.ts`, `crates/tegg-format/tests/bug_sm1_fr_fmt_14_escaped_equals.rs`.

| # | Severity | Finding | Outcome |
| --- | --- | --- | --- |
| 1 | blocker | A bold `Note` typed in a quote, or a bold `Mindmap` above a list, read back as a callout or map, so the note couldn't be saved. | Fixed: written `__…__` (D-3190). |
| 2 | major, data loss | Converting a labelled callout to an object dropped its title. | Fixed (D-3191). |
| 3 | major, data loss | A merge read the merged-away notes as Docs had saved them: properties lost, `\[\[A\]\]` left as text. | Fixed: each is cleaned first (D-3162). |
| 4 | major | A move rewrote `../Pages/A.md` in notes that didn't move. | Fixed: only in the moved note (D-3187). |
| 5 | minor | With two notes of one name, a rename and the index picked different ones. | Fixed: the linking note's folder comes first in both (D-155). |
| 6 | minor | A re-save by Docs that changes nothing gave a false conflict while an edit waited. | Fixed. |
| 7 | minor | `%` in a new name wasn't encoded in links. | Fixed: `%25`. |
| 8 | minor | `[x](../_attachments/navrh.sketch)` was listed as a broken link. | Fixed: a Markdown link without `.md` names a file. |
| 9 | minor | `>**Note: x**` gave the excerpt `e: x`. | Fixed. |
| 10 | minor | Links in a label's title couldn't be clicked in the read view. | Fixed. |
| 11 | minor | The browser tests' fakes differed from the core in excerpts. | Fixed. The graph fake answers `note` for a day's note by design: for `[[2026-10-16]]` too. |
| 12 | nit | A doc comment stood above the wrong function. | Fixed. |
| 13 | suspicion | A picture of a note (`![x](./A.md)`) became an embed block. | Confirmed and fixed: only files. |
| 14 | suspicion | A Docs-saved header closed with `...`. | No change: Tegg's reader doesn't take `...` as an end either. |
| 15 | suspicion | `\=====` could become a heading's underline. | Confirmed and fixed in both readers. |

**Changed tests.** The reviewer found every edit of an existing test to be a fair correction. The owner approved them and D-3184…D-3191 on 2026-12-13.
