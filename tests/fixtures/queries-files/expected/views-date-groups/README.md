# Expected bytes for grouping by a date per day, week, month or year

Synthetic (D-50, D-62), written by the test author with the red tests from `docs/acceptance/views.md` part six (R239…R241; D-2678…D-2684) and `docs/contracts/v1-views.md` part five (§49…§51); each file is the whole file after the action. Byte rules as `../views-display/`: LF, UTF-8 without BOM, one final newline, NFC. Don't open and re-save these files in an editor.

Clock `2026-11-19T10:00:00+01:00`. Inputs: **base** = `tests/fixtures/vaults/views/`, **overlay** = the base with `tests/fixtures/vaults/views-display/` copied over it. `notes/` hold the note after the editor's autosave (`modified:` set to the clock, D-55).

**Steps in sequence.** FR-QRY-05 AC-52 is a tour: each `types/` file is the result of every step before it, starting from the base `book.yml`; every file differs from the base only in line 13 (`views: [Rozečtené, Přečtené 2026, Výborné knihy]` becomes the block list with the item's `group_by` line).

## `types/`

| File | Input → action | Criteria |
| --- | --- | --- |
| `book-vyborne-group-finished-month.yml` | base; `Výborné knihy` › `Group` › `Finished` (step 2): `    group_by: { finished: month }` | FR-QRY-05 AC-52, FR-SYN-06 AC-60 |
| `book-vyborne-group-finished-week.yml` | then `Finished by` › `Week` (step 3): `    group_by: { finished: week }` | AC-52, AC-60 |
| `book-vyborne-group-modified-week.yml` | then `Modified` (step 4, the period carries over): `    group_by: { modified: week }` | AC-52, AC-60 |
| `book-vyborne-group-modified-period.yml` | then `Modified by` › `Schedule` (step 5): `    group_by: { modified: period }` | AC-52, AC-60 |
| `book-vyborne-group-modified-day.yml` | then `Modified by` › `Day` (step 5): `    group_by: { modified: day }` | AC-52, AC-60 |
| `book-vyborne-group-finished-year.yml` | base; `Výborné knihy` grouped by Finished per year (the type-file writer's `{ <key>: year }`) | FR-QRY-05 AC-56 (L4 writes) |

## `notes/`

| File | Input → action | Criteria |
| --- | --- | --- |
| `zobrazeni-b3-group-finished-year.md` | overlay `Pages/Zobrazení knih.md`; block 3 (`group_by: { finished: period }`) › `Group` › `Finished by` › `Year`: line 30 → `group_by: { finished: year }`, line 6 `modified:` → the clock | FR-QRY-05 AC-57 |
