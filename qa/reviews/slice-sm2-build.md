# QA review: slices SM-2 and SM-3, writing standard Markdown and converting a vault (build)

Reviewed 2026-12-13 by the `qa-reviewer` agent, from the code only, on the uncommitted build on top of 0edda1fc. First verdict: **not ready** (1 blocker, 6 major). Regression tests: `packages/doc/test/bug_sm2_review.test.ts`, `crates/tegg-jobs/tests/bug_sm2_review.rs`.

| # | Severity | Finding | Outcome |
| --- | --- | --- | --- |
| 1 | blocker, data loss | A header with no standard form was taken for a standard one, and the next added property ran into the last line. | Fixed: "already standard" and "can't be converted" are two answers. |
| 2 | major | A header with other line endings than the body got a property on its last line. | Fixed: the header's own line ending. |
| 3 | major | Clearing a list at the header's end removed the closing empty line. | Fixed. |
| 4 | major, data loss | Removing a first list left an empty line after `---`, the mark of a note saved by Google Docs. | Fixed, in old headers too. |
| 5, 6 | major | `[[#Plan]]` in a template, a capture or a converted text led to the template or to `x.md`. | Fixed: it stays as written (D-3227). |
| 7 | major | Moved text ignored Markdown's escapes in an address, and reference definitions. | Fixed. |
| 8 | minor | `Retry` could convert a note after another kind of job. | Fixed. No test: the app never offers it. |
| 9 | minor | The repaired title of a Daily Note lost its two spaces. | Fixed. |
| 10 | minor | `tags: []` left by removing every tag of a list lost the layout. | Fixed. No test: moving a task always leaves a tag. |
| 11 | minor | An imported PDF inside a sentence got the standard form. | No change: AC-27's test asks for it (D-3219). |
| 12 | minor | Text typed while a Daily Note's draft was read again could be lost. | Fixed. No test: the gap is a few milliseconds. |
| 13 | minor | The planned files could include an open note that can't change; the job waited 30 s for it. | Fixed: open notes get the dry run. |
| 14 | minor | A vault whose unread notes were left out counted as asked. | Fixed. |
| 15 | minor | `Retry` converted a note the backup doesn't hold (online-only then). | Fixed: not offered; a new conversion takes it. |
| 16 | minor | Esc while the notes are counted answered `Not now`. | Fixed. |
| 17 | nit | Notes that aren't UTF-8 were listed as read-only. | Fixed. |
| 18 | nit | An image title ending in `\|300` became a width. | Fixed: the file name is the text. |
| 19 | nit | An edited test lost its leading line break. | Restored. |
| 20 | nit | Folders were compared with case in Rust only. | Fixed. |
| 21 | suspicion | A converted link in a heading could change the heading's text, which other links use. | Confirmed and fixed (D-3228). |
| 22 | suspicion | A plain note could be taken for a joined header. | No change: it needs Docs' mark and two of Tegg's keys on one line, and is only listed. |
| 23 | suspicion | Old callouts in captured text were converted only next to a link. | Confirmed and fixed. |

**Changed tests.** The reviewer found the edits it read fair; it didn't read all of `app/webkit`, `app/e2e` and the import fixtures.
