# QA review: claude/test-build-performance-e16815 (D-3586)

Reviewer: `qa-reviewer` agent (read-only), on head af0112e6 (tree 34e56b0a).
Verdict on that head: **not ready**, only because `./verify merge` had not run yet. No defect in the code had to be fixed first.

## Findings and what was done

| Severity | Finding | Done |
| --- | --- | --- |
| Blocker | No gate pass for the head tree. | `./verify merge` runs on the final head. |
| Minor | The record's fingerprint left out `acTestPatterns`, which decide the files that are checked. A worktree with narrower patterns could record a commit for all worktrees after running only some of its AC files. | Added to the fingerprint and to CONTRACT §5.2.1, with a test. |
| Minor | `check-red` now reuses the reference vaults in the Cargo cache, whose names don't hold the generator's version. | Stated in CONTRACT §3.2.1: `./verify clean` after changing `tools/gen-vault`. |
| Minor | Without a retry, a passing test that fails once by timing counts as red. | Stated in CONTRACT §5.2. It follows from D-3586; `app-webkit-repeat` finds such tests later. |
| Minor | No batch test had a skipped testcase. | Test added. |
| Minor | The red-test review recorded no outcomes. | Added. |
| Minor | The FR-SYN-02 AC-11 change is unrelated to D-3586. | Kept as its own commit; the reviewer found it correct, and stricter than before. |

## Can a commit that isn't red be recorded?

Not found, apart from the three narrow cases above: the worktree is made new each time, so Cargo rebuilds the commit's sources; a compile error gives no testcases, which fails the file; and a batch report that can't be split by file isn't used.
