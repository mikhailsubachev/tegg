# Fixture `graph-presets/` (v1.0 slice G3, graph filter presets)

Synthetic sample files of `.tegg/graph.yml`, hand-written (D-50); no real content. **Status: no longer used by the app.** Slice GP removed graph presets (D-2913): Tegg never reads or writes `.tegg/graph.yml`. The files are kept byte for byte as inputs for GP's T1 checks, a leftover `.tegg/graph.yml` in a vault that must survive untouched (D-2930). They were written for slice G3 (`docs/acceptance/graph.md` part two) and its follow-up "G3 in the panel" (`docs/acceptance/graph-panel-g3.md`), whose preset criteria are retired with D-2913.

These files are **not** a vault and never sit in `tests/fixtures/vaults/graph/`: G1's criteria (FR-SYN-06 AC-38) check that the graph creates no `.tegg/graph.yml`, so each test copies one of these files to `.tegg/graph.yml` of its temporary copy of `tests/fixtures/vaults/graph/` (or leaves it absent). The graph vault's type keys are used: `page`, `task`, `quick-note`, `daily-note`, `cesta`, `osoba`, `projekt`, `schůzka`, `image`, `pdf`, `tag`, and the undefined `recept`. `kniha` is a type key that doesn't exist in that vault.

**Byte rules.** LF line endings, UTF-8 without BOM, every file ends with exactly one `\n`, NFC everywhere. Don't open and re-save these files in an editor; the tests compare a leftover file byte for byte. NFD and CRLF variants are made at runtime (below), because an editor or Git can normalize them.

## Input files

| File | What it holds (in G3's terms) | Used by |
| --- | --- | --- |
| `valid.yml` | the canonical format (R118): header comment, `version: 1`, three presets in flow style. `Bez štítků` hides `tag` and the unknown key `kniha`; `Jen vztahy` hides the kinds `link`, `embed`, `tag`; `Lidé a schůzky` hides every type except `osoba` and `schůzka` | FR-GRP-02 AC-46, FR-FMT-07 AC-45, FR-SYN-03 AC-50 |
| `unknown-keys.yml` | two header comments, an unknown top-level key `výchozí-pohled`, a comment inside `presets`, a quoted name `"Lidé: schůzky"`, an unknown preset key `poznámka` and `barva`, a block-style list, a trailing comment on a value line, a column-0 comment after the list | FR-GRP-02 AC-46, FR-FMT-07 AC-45, FR-SYN-03 AC-50 |
| `invalid-yaml.yml` | an unclosed flow list on **line 5** | FR-GRP-02 AC-46, FR-FMT-07 AC-45, FR-SYN-03 AC-50 |
| `entries.yml` | entries that are skipped and kept (R118 read rules): a case duplicate `lidé` of `Lidé`, the reserved `Default`, a blank name `"   "`, an entry without `name`, `hidden-types: tag` (not a list), `name: 42` (not a string); and entries that are listed: `Lidé`, `Bez druhů` (no `hidden-kinds` key = none hidden), `Neznámé spoje` (the unknown kind `backlink` is ignored and kept) | none since slice GP (kept with the set, D-2930) |
| `newer-version.yml` | `version: 2` with an unknown key `views` | none since slice GP (kept with the set, D-2930) |

## Expected outputs (removed by slice GP)

Slice GP (`docs/acceptance/graph.md` part five, R255; D-2913, D-2930) removes graph presets: Tegg never reads or writes `.tegg/graph.yml` (FR-GRP-02 AC-46), and a file left in a vault is kept byte for byte (FR-FMT-07 AC-45). The write results `expected/` and `expected-gr/` were removed with a `Fixture-Change:` trailer. The input files above stay as samples of a leftover `.tegg/graph.yml`.

## Made at runtime by the tests (never committed)

The variants below belonged to G3's preset criteria, retired with D-2913. GP's FR-FMT-07 AC-45 makes its own from `valid.yml`: CRLF, NFD, no final newline, and an empty file.

- **NFD names**: `valid.yml` with every `name:` value converted to NFD (`String.prototype.normalize('NFD')`), written as `.tegg/graph.yml` (FR-FMT-12 AC-7).
- **CRLF**: `valid.yml` and `unknown-keys.yml` with every `\n` replaced by `\r\n`; and `valid.yml` without its final newline (FR-FMT-07 AC-27).
- **Missing version**: `valid.yml` without line 2 (FR-GRP-02 AC-21).
- **Invalid versions**: `valid.yml` with `version: 0`, `version: "1"`, `version: 1.5` (unreadable, as types.md AR-07 AC-4).
- **Not UTF-8**: `valid.yml` with the byte `0xFF` inserted in line 4's name (unreadable).
- **Not a mapping / wrong shape**: `- a` (a list at the top), `presets: Bez štítků` (not a list) (unreadable).
- **Sync conflict copies**: `.tegg/graph (conflicted copy 2026-10-28).yml` and `.tegg/graph 2.yml`, each a copy of `valid.yml` with a fourth preset `Z jiného Macu` (FR-SYN-03 AC-23).
- The external writes and deletes of `.tegg/graph.yml` named in the criteria: by the helper process of ms3-shell §13.6 in L6, by the fake core in L5, by plain file writes in L4.
