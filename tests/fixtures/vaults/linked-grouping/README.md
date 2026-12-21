# Fixture `linked-grouping/` (grouping by a linked type)

Synthetic vault for `docs/acceptance/views.md` **part eight** (D-3453…D-3458): FR-QRY-05 AC-63…AC-75, AC-79, AC-85. Hand-written (D-50); every name, title and text is invented (D-62).

**Status: description only, draft (2026-12-21).** The files are written by the test author from this description, byte-exact by a script, in their own commit. Don't open and re-save them in an editor.

**How tests use it.** A vault of its own: copy this folder (without this README), then `tests/fixtures/vaults/new-empty/.tegg/` into it (Page, Task, Quick Note, Daily Note, Tag, Image, PDF). No file names clash. It is not combined with another overlay.

**Byte rules.** LF, UTF-8 without BOM, NFC everywhere (file names and content), every file ends with one `\n`. Notes are `---\n<frontmatter>\n---\n<body>`, keys in the order `id, type, title, <schema keys>, tags, review, created, modified`; `title` equals the file stem; `created` = `modified` = `2026-12-20T09:00:00+01:00` unless stated; ids `01JB5L000000000000000000<nn>` (26 characters, ULID alphabet); templates and the trashed note have none. NFD links, aliases, path-form links and code spans are runtime copies made by the tests (AC-65 step 5), not files here.

**Test clock.** `2026-12-21T10:00:00+01:00` (a Monday), Europe/Prague, region `cs`.

## Type files (`.tegg/types/`)

| File | Content |
| --- | --- |
| `projekt.yml` | `version: 1`, name `Projekt`, plural `Projekty`, `system: false`, folder `Projekty`, icon `folder`, colour `blue`, `review: false`; no attributes |
| `zpráva.yml` | `version: 1`, name `Zpráva`, plural `Zprávy`, `system: false`, folder `Zprávy`, icon `mail`, colour `teal`, `review: true`; attribute `k-projektu` (Relation `K projektu`, target type `projekt`, `multiple: true`); `views:` with one entry `name: Podle projektu`, `view: list`, `group_by: { linked: projekt }`, `sort: { by: title, order: asc }` |
| `schůzka.yml` | `version: 1`, name `Schůzka`, plural `Schůzky`, `system: false`, folder `Schůzky`, icon `users`, colour `green`, `review: false`; attributes `projekt` (Relation `Projekt`, target type `projekt`, single) and `poznámka` (Text `Poznámka`) |

## Query files (`.tegg/queries/`, R138)

| File | Content |
| --- | --- |
| `Podle projektu.yml` | header comment, `version: 1`, `title: Podle projektu`, `types: []`, `match: all`, no filters, `sort: { by: title, order: asc }`, `limit: 50`, `view: wall`, `group_by: { linked: projekt }`, `created`/`modified` `2026-12-20T09:00:00+01:00` |
| `Zprávy a úkoly.yml` | as above with `title: Zprávy a úkoly`, `types: [zpráva, task]`, `view: table`, `columns: [type, modified]`, `group_by: { linked: projekt }` |
| `Zprávy podle projektu.yml` | as `Podle projektu.yml` with `title: Zprávy podle projektu`, `types: [zpráva]`, `view: list`; the saved query behind the `type/zpráva` tab |

## Notes

| Short | Path | `type` | Frontmatter beyond the common keys | Body | What it tests |
| --- | --- | --- | --- | --- | --- |
| P1 | `Projekty/Čajovna.md` | projekt | | `Navazuje na [[Apartmán]]. Viz také [[Čajovna]].` | self-link makes no lane; P1 in `Apartmán` |
| P2 | `Projekty/Apartmán.md` | projekt | | (empty) | a lane; itself in `No Projekt` |
| P3 | `Projekty/Cesta.md` | projekt | | (empty) | a lane; collation `cs` vs `en-US`; trash and rename (AC-74) |
| P4 | `Projekty/Zahrada.md` | projekt | | (empty) | linked by nothing: never a lane |
| PX | `.trash/Projekty/Smazaný projekt.md` | projekt | | (empty) | a link to the trash makes no lane |
| PT | `_templates/Projekt/Projekt.md` | projekt | (no id, no stamps) | (empty) | a link to a template makes no lane |
| Z1 | `Zprávy/Nabídka.md` | zpráva | `k-projektu: ["[[Čajovna]]"]`, `review: unreviewed` | (empty) | relation value |
| Z2 | `Zprávy/Faktura.md` | zpráva | `k-projektu: ["[[Čajovna]]", "[[Cesta]]"]`, `review: reviewed` | (empty) | multi-value relation: two lanes |
| Z3 | `Zprávy/Bez projektu.md` | zpráva | `review: unreviewed` | `Viz [[Neexistující projekt]].` | unresolved link makes no lane |
| S1 | `Schůzky/Porada.md` | schůzka | `projekt: "[[Apartmán]]"`, `poznámka: "Navazuje na [[Cesta]]"` | (empty) | relation and link inside property text: two lanes |
| S2 | `Schůzky/Do koše.md` | schůzka | | `[[Smazaný projekt]] a [[_templates/Projekt/Projekt\|šablona]]` | trash and template links: `No Projekt` |
| T1 | `Tasks/Objednat čaj.md` | task | `status: To do` | `Pro [[Čajovna]].` | body link; live edit (AC-74) |
| T2 | `Tasks/Zaplatit zálohu.md` | task | `status: To do` | `![[Apartmán]]` | an embed counts |
| Q1 | `Quick Notes/Nápad na menu.md` | quick-note | `tags: [cesta]`, `review: unreviewed` | `Pro [[Čajovna]] i [[Cesta]].` | two lanes from the body; a tag isn't a link |
| Q2 | `Quick Notes/Jen štítek.md` | quick-note | `tags: [čajovna]`, `review: unreviewed` | `Bez odkazu.` | tag only: `No Projekt` |
| D1 | `Daily/2026-12-21.md` | daily-note | `title: "2026-12-21"`, `date: 2026-12-21`, `review: unreviewed` | `Schůzka k [[Apartmán]].` | a Daily Note result; digits sort first |
| PG | `Pages/Přehled.md` | page | | `[[Čajovna]], [[Nabídka]] a [[2026-12-21]].` | lanes of `Linked: Zpráva` and `Linked: Daily Note` (AC-69, AC-71) |

## Golden lanes (R277; the criteria are authoritative)

`query/Podle projektu` (15 results: P1…P4, Z1…Z3, S1, S2, T1, T2, Q1, Q2, D1, PG; sort Title ↑, region `cs`):

| Lane | Items, in order | Count |
| --- | --- | --- |
| `Apartmán` | 2026-12-21 (D1), Čajovna (P1), Porada (S1), Zaplatit zálohu (T2) | 4 |
| `Cesta` | Faktura (Z2), Nápad na menu (Q1), Porada (S1) | 3 |
| `Čajovna` | Faktura (Z2), Nabídka (Z1), Nápad na menu (Q1), Objednat čaj (T1), Přehled (PG) | 5 |
| `No Projekt` | Apartmán (P2), Bez projektu (Z3), Cesta (P3), Do koše (S2), Jen štítek (Q2), Zahrada (P4) | 6 |

Region `en-US`: `Apartmán`, `Čajovna`, `Cesta`, `No Projekt` (same items). No lane for Zahrada, Smazaný projekt, the template or `Neexistující projekt`.

`query/Zprávy a úkoly` (Table): `Apartmán` (Zaplatit zálohu), `Cesta` (Faktura), `Čajovna` (Faktura, Nabídka, Objednat čaj), `No Projekt` (Bez projektu).

`type/zpráva` tab `Zprávy podle projektu` (List; a tab runs the saved query of its name, so that query has `types: [zpráva]`): `Cesta` (Faktura), `Čajovna` (Faktura, Nabídka), `No Projekt` (Bez projektu).

Over all types grouped by `Linked: Zpráva`: `Nabídka` (Přehled), `No Zpráva` (the 14 others). By `Linked: Daily Note`: `2026-12-21` (Přehled), `No Daily Note` (the 14 others).
