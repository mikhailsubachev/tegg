# Overlay `graph-hubs/` (slice GL, the graph's layout)

Synthetic overlay for `docs/acceptance/graph.md` **part six** (slice GL, R257…R259; D-2944…D-2959; plan
`docs/plans/gl-graph-layout-plan.md` §5). Hand-written (D-50); every name, title and text is invented (D-62).
**Status: approved** with part six's criteria (2026-12-11; AP-2325…AP-2333 → D-2960…D-2968, BRD v1.401). The graph never writes, so every file keeps its
bytes, mtime and inode in every test.

**How tests use it.** A part-six test that names this overlay copies `tests/fixtures/vaults/graph/` (without its
README; its runtime hub, Třicítka and notes as that README says), then this folder (without this README), then
`tests/fixtures/vaults/new-empty/.tegg/`. This folder **adds** files only; it replaces nothing. No file of `graph/`
links to these files and none of these links into `graph/`, so no count in `graph/`'s README changes (Plán, `#účty`,
the hub and the rest keep their walks, degrees and filter scenarios).

**Byte rules.** LF line endings, UTF-8 without BOM, every file ends with exactly one `\n`, NFC everywhere (file names
and content). Every file is `type: page` with `created` and `modified` `2026-10-01T10:00:00+02:00`. Ids are
`01JBGL0000000000000000<xnnn>` (26 characters); they are opaque strings, not checked against the ULID alphabet (`L`
isn't in it), as in `obsidian-check/`. Don't open and re-save these files in an editor. NFD copies are made at runtime.

## Files (`Pages/Domácnost/` and `Pages/Tři sousedé/`)

`→` lists what the file itself links to (body links; each link is one edge per pair, D-902).

| Short | File | id | → |
| --- | --- | --- | --- |
| Domácnost | `Pages/Domácnost/Domácnost.md` | D001 | Zahrada, Dílna, Knihovna, Kuchyně, Garáž, Adresa, Klíče |
| Zahrada | `Pages/Domácnost/Zahrada.md` | D002 | Zahrada 01…08, Kuchyně, Bylinky |
| Dílna | `Pages/Domácnost/Dílna.md` | D003 | Dílna 01…07, Garáž, Nářadí, Katalog |
| Knihovna | `Pages/Domácnost/Knihovna.md` | D004 | Knihovna 01…09, Katalog |
| Kuchyně | `Pages/Domácnost/Kuchyně.md` | D005 | Kuchyně 01…06, Bylinky |
| Garáž | `Pages/Domácnost/Garáž.md` | D006 | Garáž 01…06, Nářadí, Katalog |
| Adresa, Klíče | `Pages/Domácnost/Adresa.md`, `Klíče.md` | D007, D008 | — (`Konec.`) |
| Bylinky, Nářadí, Katalog | `Pages/Domácnost/Bylinky.md`, `Nářadí.md`, `Katalog.md` | D009, D010, D011 | — (`Konec.`) |
| Hub leaves | `Pages/Domácnost/Zahrada NN.md` (01…08), `Dílna NN.md` (01…07), `Knihovna NN.md` (01…09), `Kuchyně NN.md` (01…06), `Garáž NN.md` (01…06) | D1NN, D2NN, D3NN, D4NN, D5NN | — (`Konec.`) |
| Tři sousedé | `Pages/Tři sousedé/Tři sousedé.md` | T001 | Sklep, Půda, Balkon |
| Sklep, Půda, Balkon | `Pages/Tři sousedé/Sklep.md`, `Půda.md`, `Balkon.md` | T002, T003, T004 | — (`Konec.`) |

51 files: Domácnost's set 47 (1 centre, 5 hubs, 36 hub leaves, 3 shared leaves, 2 own leaves), Tři sousedé's 4.

## Domácnost

**Edges** (52, all links):

| # | Pairs | Count |
| --- | --- | --- |
| F1…F7 | Domácnost – Zahrada, Dílna, Knihovna, Kuchyně, Garáž, Adresa, Klíče | 7 |
| F8, F9 | Zahrada – Kuchyně; Dílna – Garáž (hub–hub) | 2 |
| F10…F45 | each hub – its own leaves: Zahrada 8, Dílna 7, Knihovna 9, Kuchyně 6, Garáž 6 | 36 |
| F46…F52 | Bylinky – Zahrada, Kuchyně; Nářadí – Dílna, Garáž; Katalog – Knihovna, Dílna, Garáž | 7 |

**Vault-wide degree** (D-975; equal to the drawn degree at depth 2): Zahrada 11, Dílna 11, Knihovna 11, Garáž 10,
Kuchyně 9, Domácnost 7, Katalog 3, Bylinky 2, Nářadí 2, every other file 1.

**Walks** (nodes include the centre; nothing beyond depth 2 exists, so depth 3 equals depth 2):

| Centre | Depth 1 | Depth 2 = depth 3 |
| --- | --- | --- |
| Domácnost | **8 nodes, 9 edges** (F1…F9): a ring (≤ 14, tiles) | **47 nodes, 52 edges**: dots; under the panel's and the phone's cap of 60, so all drawn there too |
| Zahrada | 12 nodes (Domácnost, Zahrada 01…08, Kuchyně, Bylinky) | — |

**Drawn degrees.** Depth 1: Domácnost 7; Zahrada, Dílna, Kuchyně, Garáž 2 (the centre and the hub–hub link); Knihovna,
Adresa, Klíče 1. Depth 2: as the vault-wide degrees above.

**Heavy nodes** (R258: drawn degree ≥ 6 and among the first q = max(1, ⌈0.1 × (N − 1)⌉) non-centre nodes):

| Graph | N | q | Heavy | Hub mode |
| --- | --- | --- | --- | --- |
| Domácnost at depth 1 | 8 | 1 | none (at most 2 links) | off |
| Domácnost at depth 2 | 47 | ⌈4.6⌉ = 5 | Zahrada, Dílna, Knihovna, Garáž, Kuchyně (the next, Katalog, has 3) | on, h = 5 heavy depth-1 nodes on the hub ring |

**R121's order** (depth, vault-wide degree descending, path by code point):
- depth 1: Dílna, Knihovna, Zahrada (11 each, by path), Garáž (10), Kuchyně (9), Adresa, Klíče (1 each);
- depth 2: Katalog (3), Bylinky, Nářadí (2), then the 36 hub leaves by path (`Dílna 01`…, `Garáž 01`…, `Knihovna 01`…,
  `Kuchyně 01`…, `Zahrada 01`…).

**Angles** (θ = −90° + k × 360°/n, clockwise from the top):
- depth 1 ring (n = 7, no heavy node, R121's order): Dílna −90°, Knihovna ≈ −38.6°, Zahrada ≈ 12.9°, Garáž ≈ 64.3°,
  Kuchyně ≈ 115.7°, Adresa ≈ 167.1°, Klíče ≈ 218.6°;
- depth 2 hub ring before the fill step (h = 5): Dílna −90°, Knihovna −18°, Zahrada 54°, Garáž 126°, Kuchyně 198°.
  The fill step scales each half-axis on its own, so after it the angles change but Dílna stays directly above the
  centre and the clockwise order stays (FR-GRP-01 AC-77 (4)).

**D-2957's checks** (FR-GRP-01 AC-77): (a) the five hubs pairwise ≥ 1.5 × `distance` apart; (b) each of the 36 hub
leaves nearer its hub than any other hub; (c) Bylinky nearer Zahrada and nearer Kuchyně than Zahrada–Kuchyně, Nářadí
likewise with Dílna and Garáž, Katalog nearer each of Knihovna, Dílna, Garáž than the closest two of them.

## Tři sousedé (the owner's case)

Depth 1, 2 and 3: **4 nodes, 3 edges**; degrees Tři sousedé 3, the others 1; no heavy node. R121's order Balkon, Půda,
Sklep (by path), so Balkon at −90°, Půda at 30°, Sklep at 150°. Short labels: the natural radius is `ringMin` in every
view.

## Per-view numbers (R259)

| View | Canvas | `ringMin` | `distance` | `HUB_ARC` | R_h for h = 5 before the cut | 1.5 × `distance` |
| --- | --- | --- | --- | --- | --- | --- |
| Full view, 1,440 × 980 | W × 640 (W from the DOM) | 140 | 140 | 308 | 245.1 | 210 |
| Panel at 288 px | 260 × ≥ 600 | 90 | 72 | 158.4 | 126.1 | 108 |
| Tall panel (400 px) | 372 × 1,250 | 93 | 72 | 158.4 | 126.1 | 108 |
| Panel at 480 px | 452 × ≥ 600 | 113 | 72 | 158.4 | 126.1 | 108 |
| Panel at 240 px | 212 × ≥ 600 | 90 | 72 | 158.4 | 126.1 | 108 |
| Phone 412 × 915 | 412 × (from the DOM) | 103 | 140 | 308 | 245.1 | 210 |
| Phone 360 × 800, landscape 915 × 412 | from the DOM | 90 | 140 | 308 | 245.1 | 210 |

## Souhvězdí (generated at runtime, never committed)

NFR-PERF-11 AC-6 (a 150-node layout in hub mode) and FR-GRP-01 AC-75, AC-76, AC-77 (5) need ten hubs and 150 nodes.
The tests that name **Souhvězdí** (L1 builds the result in memory; L5 through the fake core; L6 writes the files into
the temporary copy before indexing) use these 150 files; nothing else links to them. Same file shape as this overlay:

```
---
id: 01JBGL0000000000000000S<nnn>
type: page
title: <title>
created: 2026-10-01T10:00:00+02:00
modified: 2026-10-01T10:00:00+02:00
---
<body>
```

(LF, NFC, one final newline; `<nnn>` three digits; `NN` = `01`…`10`, `MM` = `01`…`13`; links in a body separated by
one space):

| File | `<nnn>` | Title | Body |
| --- | --- | --- | --- |
| `Pages/Souhvězdí/Souhvězdí.md` | 000 | `Souhvězdí` | `[[Hvězda 01]] … [[Hvězda 10]]` (10 links) |
| `Pages/Souhvězdí/Hvězda NN.md` | NN (001…010) | `Hvězda NN` | `[[Hvězda NN-01]] … [[Hvězda NN-13]]` (13 links) |
| `Pages/Souhvězdí/Hvězda NN-MM.md` | 10 + 13·(NN − 1) + MM (011…140) | `Hvězda NN-MM` | `Konec.` |
| `Pages/Souhvězdí/Mlhovina NN.md` (NN = `01`…`09`) | 140 + NN (141…149) | `Mlhovina NN` | `[[Hvězda NN]] [[Hvězda <NN + 1>]]` |

**Degrees:** Souhvězdí 10; Hvězda 01 and 10: 15; Hvězda 02…09: 16; each Hvězda NN-MM 1; each Mlhovina 2.

**Expected:**

| Centre | Depth | Nodes | Edges | Heavy | Notes |
| --- | --- | --- | --- | --- | --- |
| Souhvězdí | 1 | 11 | 10 | none (q = 1; every Hvězda has 1 drawn link) | a ring |
| Souhvězdí | 2 (= 3) | 150 | 158 (10 + 130 + 18) | q = ⌈14.9⌉ = 15: the ten Hvězda (the next by degree, the Mlhovina, have 2) | full view: total 150, not truncated, no banner; panel: Too many, `Depth 1 · 11`; phone: 60 kept |

R121's order at depth 1 (= the hub ring's order at depth 2, from the top): Hvězda 02, 03, …, 09 (16 each, by path),
Hvězda 01, Hvězda 10 (15). R_h for h = 10: 490.2 px in the full view (before the cut to 0.75 × the capped room).

## Přístav (generated at runtime, never committed; D-2961)

FR-GRP-01 AC-75, AC-76 (5), AC-80 and FR-GRP-05 AC-16 need a ring (≤ 14 drawn nodes) with two heavy depth-1 nodes whose
heavy slots differ from R121's order. Written by the tests that name **Přístav**, the same file shape, ids
`01JBGL0000000000000000P<nnn>`:

| File | `<nnn>` | Title | Body |
| --- | --- | --- | --- |
| `Pages/Přístav/Přístav.md` | 000 | `Přístav` | `[[Kotva]] [[Maják]] [[Bóje 1]] [[Bóje 2]] … [[Bóje 9]]` (11 links) |
| `Pages/Přístav/Kotva.md` | 001 | `Kotva` | `[[Bóje 1]] [[Bóje 2]] [[Bóje 3]] [[Bóje 4]] [[Bóje 5]] [[Maják]]` |
| `Pages/Přístav/Maják.md` | 002 | `Maják` | `[[Bóje 6]] [[Bóje 7]] [[Bóje 8]] [[Bóje 9]]` |
| `Pages/Přístav/Bóje N.md` (N = 1…9) | 002 + N (003…011) | `Bóje N` | `Konec.` |

**Degrees:** Přístav 11, Kotva 7, Maják 6, each Bóje 2. Depth 1 (= 2 = 3): **12 nodes, 21 edges** (11 + 6 + 4), tiles.
q = ⌈1.1⌉ = 2: Kotva and Maják are heavy (h = 2), hub mode on. R121's order: Kotva, Maják, Bóje 1…9. Slots (n = 11):
Kotva 0 (−90°), Maják ⌊11/2⌋ = 5 (≈ 73.6°), Bóje 1…4 slots 1…4, Bóje 5…9 slots 6…10. R121's order alone would put
Maják in slot 1.

## Made at runtime by the tests (never committed)

- `graph/`'s runtime files as its README says (the hub, Třicítka, Dvě otázky, Krátké eseje) where a criterion names
  them.
- Souhvězdí and Přístav above.
- External edits by the helper process (L6) or the fake core (L5): `Viz [[Domácnost]].` appended to
  `Pages/Tři sousedé/Sklep.md` and removed again (FR-GRP-01 AC-79 (1)); ` [[Paprsek 02]] [[Paprsek 03]] [[Paprsek 04]]
  [[Paprsek 05]] [[Paprsek 06]]` appended to the hub's `Pages/Hub/Paprsek 01.md` (AC-79 (4)); `Viz [[2026-10-07]].`
  appended to `graph/`'s `Pages/Osamělá.md` (AC-79 (3)).
- Hand-built L1 models (FR-GRP-01 AC-74 (4), AC-76 (2), (6)): a centre `Střed` with depth-1 nodes `Bod číslo NN`
  (12 characters each), and the quota and tie tables; never files.

## Committed expected file

- `expected/layout-0131.json` (FR-GRP-01 AC-78 (2); D-2965; contract `docs/contracts/v1-graph.md` §21.8): the
  positions 0.13.1's `layout()` gives (commit 700f9ec9, before slice GL) for Rozcestník at depths 1 and 2, Široký at
  depth 1, Uzel 01-a at depths 1 and 2 and Třicítka at depth 1, on 820 × 640 with the full view's options (cap 150)
  and on 300 × 340 with the panel's (cap 60; Rozcestník at depth 2 and Široký at depth 1 are listed under `skipped`:
  the panel shows Too many). Written by `cd app && node scripts/gen-layout-0131.mjs`, which always runs commit
  700f9ec9's code; `--check` compares. Changing it needs a `Fixture-Change:` trailer.
