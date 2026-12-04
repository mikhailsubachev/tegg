# Overlay `views-date-groups/` (grouping by a date per day, week, month or year)

Synthetic overlay for `docs/acceptance/views.md` **part six** (D-2678…D-2684), criterion FR-QRY-05 AC-54 step 4. Hand-written (D-50); every name, title and text is invented (D-62).

**Why an overlay.** The base `tests/fixtures/vaults/views/` and the overlay `views-display/` are counted by earlier parts (17 books, R193, R228, R241). A book whose `modified:` is just after midnight in Prague but still the day before in UTC would change those counts, so it lives here and only AC-54 step 4 adds it.

**How tests use it.** Copy `tests/fixtures/vaults/views/` (without its README), then this folder (without this README) over it, then `tests/fixtures/vaults/new-empty/.tegg/`. It only **adds** one file; it is not combined with `views-display/`.

**Byte rules.** LF, UTF-8 without BOM, every file ends with one `\n`, NFC everywhere (file names and content). Don't open and re-save these files in an editor.

**Test clock.** As part six: `2026-11-19T10:00:00+01:00` (a Thursday), Europe/Prague, region `cs`.

| File | What it is | What it tests |
| --- | --- | --- |
| `Books/Půlnoční vlak.md` | a Book, id `01JB5V00000000000000000061`, `modified: 2026-11-18T23:30:00Z` (00:30 on Thursday 19 November in Prague), no `finished` | AC-54 step 4: grouped by Modified per day it is in `Today · Thu 19 Nov`, not in `Wed 18 Nov` (R240: the local date in the vault's time zone). Golden: `tests/fixtures/queries-files/expected-date-groups.json` case `modified-day-desc-midnight` |
