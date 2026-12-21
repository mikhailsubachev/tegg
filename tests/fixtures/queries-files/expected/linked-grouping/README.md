# Expected bytes for grouping by a linked type

Synthetic (D-50, D-62), written by the test author with the red tests from `docs/acceptance/views.md` part eight (R277, R278; D-3453…D-3458) and `docs/contracts/v1-views.md` part seven (§62.3, §68). Each file is the whole file after the action. LF, UTF-8 without BOM, one final newline, NFC. Don't open and re-save these files in an editor.

Clock `2026-12-21T10:00:00+01:00`. Input: `tests/fixtures/vaults/linked-grouping/` with `new-empty/.tegg/`. A `modified:` line set by a write is the clock.

| File | Input → action | Criteria |
| --- | --- | --- |
| `queries/vse.yml` | the runtime query `Vše` (all types, ungrouped, Wall), written into `.tegg/queries/Vše.yml` by the tests | FR-QRY-05 AC-63 |
| `queries/vse-linked-projekt.yml` | `Vše` › `Group` › `Linked object` › `Projekt`: `group_by: { linked: projekt }` added after `view:`, `modified:` | AC-63 step 4 |
| `queries/podle-projektu-tags.yml` | `Podle projektu` › `Group` › `Tags` | AC-69 |
| `queries/podle-projektu-zprava.yml` | `Podle projektu` › `Linked object` › `Zpráva` (from the fixture's file) | AC-69 |
| `queries/podle-projektu-none.yml` | `Podle projektu` › `None`: the line removed | AC-69 |
| `types/zprava-podle-projektu-daily-note.yml` | `type/zpráva` tab `Zprávy podle projektu` › `Linked object` › `Daily Note` (no `modified:` in a type file) | AC-70 step 2 |
| `types/projekt-zakazka.yml` | Type settings of Projekt, name → `Zakázka` | AC-85 |
| `notes/blok-projektu.md` | a runtime Page `Pages/Blok projektů.md` with a reference fence (own `view: list`, `group_by: tags`) | AC-71 |
| `notes/blok-projektu-daily-note.md` | its block › `Group` › `Linked object` › `Daily Note`: the fence's line, `modified:` | AC-71 |
