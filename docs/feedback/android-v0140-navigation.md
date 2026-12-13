# Feedback: Android v0.14.0, navigation and Search (owner, 2026-12-12)

Seen on the owner's phone (a note with the five tabs). Triage as in `ms6-v0120.md`: **bug** means the build contradicts
an existing AC, decision or board; **change** means new behaviour and needs a D-xx. Decisions are D-3120 onward, points
AP-2600 onward, ACs [android-menu.md](../acceptance/android-menu.md).

| # | Finding (owner's words) | Triage |
|---|---|---|
| F1 | "Center upper and main navigation" | bottom bar: **bug** (below); the note's tabs: change, D-3120 |
| F2 | "Make menu a home of the app" | change: D-3121 (the drawer of RA10 becomes a page) |
| F3 | "Allow back gesture on the phone to go back when switching the sub-nav tabs" | change: D-3123 (reverses D-3055 for Back) |
| F4 | "Go back gesture on open (first nav) must open home (menu)" | change: D-3122 |
| F5 | "Search does not correspond with designs" | **bug** against board `Mobile` N7 and `Mobile2` N19; what the rows hold: D-3124 |

## Cause of F1

AND-5a gave the bottom bar five columns (`grid-template-columns: repeat(5, 1fr)`, `phone.css`). AND-6 removed its
`Graph` item (D-3041) but not the fifth column, so the four items sit in the left four fifths. The AC tests check the
items' order and size, not their place.

## Cause of F5

AND-2 put the desktop's Search page into the phone frame and moved only the field to the app bar. Its filters, count line,
rows and empty states kept the desktop's layout: a bordered `Type: all` box above a separate tag field, the date and tag
chips in each row, and two clear buttons (the browser's own beside Tegg's). FR-SRC-03 AC-22 checks the content, not N7's
layout.

## The owner's answers (2026-12-12)

| Question | Answer |
|---|---|
| What the menu becomes | A full-screen page; the bottom bar's first item opens it; the drawer goes |
| What shows on open | The last note; the first Back opens the menu page, the next leaves the app (since D-3154, 2026-12-13: it stays open) |
| Back on a note's tabs | Retraces each tab, then leaves the note (since D-3153, 2026-12-13: shows the note's content, then leaves it) |
| Search rows | N7's layout, with the matched words highlighted; no date, no tag chips |
