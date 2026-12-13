# QA review: claude/phone-nav-home (the phone's Menu page)

Reviewed at 1be3c20f by the `qa-reviewer` agent, 2026-12-12. Criteria: `docs/acceptance/android-menu.md`.

| # | Severity | Finding | Outcome |
|---|---|---|---|
| 1 | blocker | No push gate on the head tree | `./verify merge` runs on the final tree |
| 2 | major | `Move to trash` after tab steps stayed on the trashed note (FR-HIS-01 AC-16) | fixed: `step('back')`; red test first |
| 3 | major | The Menu page was not the root when a page was opened before the landing (FR-NAV-03 AC-22) | fixed: the root is set when the vault opens; red test first |
| 4 | minor | An undone outline jump could move the Note tab's place later (FR-NAV-03 AC-23) | fixed; red test first |
| 5, 6 | minor | Tags sheet: `×` and `Clear` raised the keyboard; at most 12 tags listed (FR-SRC-03 AC-23) | fixed; red test first |
| 7 | minor | Contract §3, the AND-3 and sync criteria, D-2401 and D-2402 still named the drawer or the old landing | fixed |
| 8 | note | Commit trailers not checked by the reviewer | checked by the gate (`ac-test-protection`) |

Regression tests: `app/webkit/bug_menuqa_fr_nav_03_back_after_trash_and_early_navigation_phone.test.ts`.
