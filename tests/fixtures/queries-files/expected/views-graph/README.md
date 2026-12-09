# Expected bytes for slice GR-2 (a Graph display on type-page views)

Synthetic (D-50, D-62), written by the test author with the red tests from `docs/acceptance/views.md` part seven
(R247…R251) and `docs/contracts/v1-views.md` §59.4; each file is the whole file after the action. Byte rules as
`../views-display/`: LF, UTF-8 without BOM, one final newline, NFC; the `-crlf` files use CRLF on every line, the
`-no-newline` files have no final newline. Don't open and re-save these files in an editor.

Clock `2026-11-19T10:00:00+01:00`. Inputs: **base** = `tests/fixtures/vaults/views/`, **overlay** = the base with
`tests/fixtures/vaults/views-graph/` copied over it. `notes/` hold the note after the editor's autosave (`modified:` set
to the clock, D-55). Where a row lists steps, each file is the result of every step before it, starting from the input.

## `types/`

| File | Input → action | Criteria |
| --- | --- | --- |
| `book-prectene-view-graph.yml`, `book-prectene-view-table.yml` | base; `Graph` on the `Přečtené 2026` tab (line 13 becomes a block list with the item `name: Přečtené 2026` / `view: graph`); then `Table` (only the `view` line). `Use the query's display` gives the base `book.yml` | FR-QRY-07 AC-38 (1), (3) |
| `book-overlay-rozectene-view-graph.yml` | overlay; `Graph` on the `Rozečtené` tab: line 14 becomes `  - name: Rozečtené` / `    view: graph` | AC-38 (4) |
| `book-overlay-vyborne-view-table.yml` | overlay; `Table` on `Výborné knihy`: line 17 only (`Graph` again gives the overlay file) | AC-47 |
| `book-overlay-crlf-input.yml`, `book-overlay-no-newline-input.yml` → `book-overlay-vyborne-view-table-crlf.yml`, `-no-newline.yml` | the CRLF and no-final-newline copies of the overlay `book.yml`; `Table` on `Výborné knihy` | FR-FMT-07 AC-44 |

## `queries/`

| File | Input → action | Criteria |
| --- | --- | --- |
| `new-view-graph-autor.yml`, `new-view-graph-book.yml` | `New view` › `Graph` + `Done` on `type/autor`, `type/book` (as `../views-display/queries/new-view-wall-*.yml` with `view: graph`; no `columns`, `group_by` or `lanes`) | FR-QRY-07 AC-39 |
| `propojene-knihy-columns-genres.yml`, `propojene-knihy-view-list.yml` | overlay; on `query/Propojené knihy`: `Columns` › `Genres` (the `columns` line and `modified:`; line 10 `view: graph` kept); `List` from the overlay file (line 10 and `modified:`) | FR-QRY-06 AC-30 |
| `svazky-sort-desc.yml` | overlay; `Title ↓` on `query/Svazky`: the `sort` line and `modified:` | FR-FMT-07 AC-44 |

## `notes/`

| File | Input → action | Criteria |
| --- | --- | --- |
| `graf-v-poznamce-b2-view-wall.md` | overlay Graf v poznámce; `Wall` in block 2: line 18 `view: wall` (one autosave) | FR-FMT-06 AC-9 (3) |
| `graf-v-poznamce-b1-view-list.md` | overlay Graf v poznámce; `List` in block 1: `view: list` inserted after line 11 | AC-9 (3) |
| `graf-v-poznamce-b2-use-query.md` | overlay Graf v poznámce; `Use the query's display` in block 2: line 18 removed | AC-9 (4) |
