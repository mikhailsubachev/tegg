# Overlay `views-graph/` (v1.0 slice GR-2, a Graph display on type-page views)

Synthetic overlay for `docs/acceptance/views.md` **part seven** (slice GR-2, R247…R251; D-2838…D-2845). Hand-written (D-50); every name, title and text is invented (D-62). The criteria that use it were approved on 2026-12-09 (D-2859…D-2879).

**How tests use it.** A part-seven test that names this overlay copies `tests/fixtures/vaults/views/` (without its README), then this folder (without this README) over it, then `tests/fixtures/vaults/new-empty/.tegg/`. This folder **replaces** `.tegg/types/book.yml` and **adds** the files below; nothing else. It is not combined with `views-usage/`, `views-tasks/`, `views-display/` or `views-date-groups/`.

**Byte rules.** LF, UTF-8 without BOM, every file ends with one `\n`, NFC everywhere (file names and content; the red-test commit checks it). Don't open and re-save these files in an editor. NFD, CRLF and no-final-newline variants are made at runtime.

**Test clock.** `2026-11-19T10:00:00+01:00` (a Thursday), Europe/Prague, region `cs`.

## Files

| File | Differs from the base by | What it tests |
| --- | --- | --- |
| `.tegg/types/book.yml` | line 13 `views:` as a block list: 14 `  - Rozečtené`, 15 `  - Přečtené 2026`, 16 `  - name: Výborné knihy`, 17 `    view: graph`, 18 `    group_by: author`, 19 `  - Propojené knihy`, 20 `  - Svazky`; `attributes:` moves from line 14 to line 21; every other byte equals the base | an own `view: graph` over a Table query with a kept `group_by` (FR-QRY-07 AC-47); two tabs whose query default is Graph |
| `.tegg/queries/Propojené knihy.yml` | new: `has_none_of [odloženo]`, `sort: { by: title, order: asc }`, `limit: 10`, `view: graph` (line 10), `columns: [author, status]`, created and modified `2026-11-18T21:00:00+01:00` | the query default Graph; a block and `query/<name>` draw it as a Table of 10 rows (D-2840); `limit` ignored in Graph (AP-2273) |
| `.tegg/queries/Svazky.yml` | new: `tags has_any_of [svazek]`, title ↑, `limit: 50`, `view: graph`, `columns: [author, status]`, created and modified `2026-11-18T22:00:00+01:00` | the cap with the generator below; the empty state without it |
| `Books/Atlas mlhy.md` | new book, id `…41`, Reading, Excellent, `[Cestopis]`, author Eva Lindová, `inspirace: "[[Cizí přístavy]]"` (a key without a definition: a relation edge, D-971); body: links to Mapa bez severu and `[[Noční vlak\|nočnímu vlaku]]` (an alias), the embed `![[Čarovná mapa]]`, a self-link, the unresolved `[[Neexistující kniha]]` and a link to its author | every kind of edge among results; not-edges; the most connected result (vault-wide degree 6) |
| `Books/Mlhy nad Vltavou.md` | new book, id `…42`, To read, `[Román]`, author Lucie Horká, `tags: [doporučené]`, `předloha: "[[Dům u řeky]]"`; body links and embeds Atlas | two kinds on one pair = one edge; a relation by an undefined key; a shared tag (with Mapa bez severu and Dům u řeky) is not an edge |
| `_templates/Book/Kniha.md` | new template linking Mapa bez severu and Noční vlak | never a node, never an edge (FR-TPL-07) |
| `Pages/Graf v poznámce.md` | new note, id `…43`, created and modified `2026-11-18T23:00:00+01:00`. Block 1 (lines 10…12): `saved: Propojené knihy`. Block 2 (lines 16…19): `saved: Rozečtené`, `view: graph` | blocks read `view: graph` as a Table and keep it (D-2840, FR-FMT-06 AC-9) |

Base links that matter: `Pages/Čtení 2026.md` links Mapa bez severu and Noční vlak (a page, never a node). No base book links another book.

## Expected (views.md R250)

- Edges among the 19 books: Atlas–Mapa bez severu (link), Atlas–Noční vlak (link), Atlas–Čarovná mapa (embed), Atlas–Cizí přístavy (relation `inspirace`), Mlhy–Atlas (link and embed, one edge), Mlhy–Dům u řeky (relation `předloha`). 6 edges; 7 linked books; 12 not linked.
- Vault-wide degrees (D-975: distinct objects, tag nodes and authors included): Atlas 6; Mapa bez severu 4 (Eva, `doporučené`, Čtení 2026, Atlas); Mlhy 4 (Lucie, `doporučené`, Atlas, Dům); Noční vlak 3; Dům u řeky 3; Čarovná mapa 2; Cizí přístavy 2.
- `Rozečtené` (Reading or To read, not `odloženo`): Noční vlak, Světla přístavu, Účetní ze Žižkova, Dům u řeky, Kniha o horách, Atlas, Mlhy; 3 edges.
- `Výborné knihy` (Excellent): Mapa bez severu, Cizí přístavy, Čarovná mapa, Atlas; 3 edges.
- `Propojené knihy`: 18 books in Graph; the first 10 by title (`cs`) in a Table: Atlas mlhy, Cizí přístavy, Čarovná mapa, Čtvrtá zima, Dům u řeky, Kniha o čaji, Kniha o horách, Mapa bez severu, Mlhy nad Vltavou, Noční vlak.

## The Svazky generator (runtime, never committed)

The cap criteria (FR-QRY-07 AC-40, AC-45, FR-SYN-06 AC-63) write N books into the temporary copy before indexing, N = 160 (or 1,100 for the "above 1,000" case). For NNN = 001…N (zero-padded to 3 digits; 4 digits `1000`…`1100` above 999), `Books/Svazek NNN.md`:

```
---
id: 01JB5V0000000000000000<k>
type: book
title: Svazek NNN
status: To read
tags: [svazek]
created: 2026-11-01T09:00:00+01:00
modified: 2026-11-01T09:00:00+01:00
---
<body>
```

`<k>` is 4 digits: `1` and NNN padded to 3 digits for NNN ≤ 999 (`1001`…`1999`), and `2` and the last 3 digits for 1000…1100 (`2000`…`2100`), so no two ids clash. LF, NFC, one final newline. Bodies (links separated by one space):

| NNN | Body |
| --- | --- |
| 001 | `[[Svazek 002]] … [[Svazek 041]]` (40 links) |
| 002…041 | `[[Svazek <NNN + 40>]]` (to 042…081) |
| 042…081 | `Konec.` |
| 082…150 | `[[Svazek 001]]` |
| 151…N | `Bez odkazů.` |

149 edges. Vault-wide degrees (the tag `svazek` counts, D-975): 001 110; 002…041 3; 042…150 2; 151…N 1. The cap (150, degree first) keeps exactly 001…150 whatever the tie rule; `Show all` (N = 160) draws 160 nodes and 149 edges; with N = 1,100 there is no `Show all`. With the generator `All Books` has 19 + N results; no criterion counts that cap.

## Made at runtime by the tests (never committed)

- NFD copies: Mlhy's body link to Atlas in NFD bytes; `Books/Čarovná mapa.md` renamed to its NFD name (FR-FMT-12 AC-21).
- CRLF and no-final-newline copies of this `book.yml` (FR-FMT-07 AC-44).
- `views:` items with `view: Graph`, `view: graf` (AR-07 AC-13).
- External edits by the helper process (L6), the fake core (L5) or plain writes (L4): `[[Mapa bez severu]]` added to `Books/Kniha o horách.md`, `předloha` removed from Mlhy, a new book, Atlas moved to `.trash/`, Mlhy's status set to `Read` (FR-QRY-09 AC-11).
- `ui-state.json` with `graph.full.sizeByLinks: false` (FR-QRY-07 AC-43) and with `allView.book` (FR-TYP-09 AC-40).
- The benchmark view `Graf` over the reference vault's largest type (NFR-PERF-11 AC-4).
- Expected bytes after writes go to `tests/fixtures/queries-files/expected/views-graph/`, written by the test author with the red tests.
