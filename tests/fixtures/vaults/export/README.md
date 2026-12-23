# Fixture `export/` (slice EX-1, export one note)

Synthetic vault for `docs/acceptance/export.md` (FR-EXP-01…05) and `docs/contracts/v1-export.md`. The tests copy `new-empty/.tegg/` into it (no file names clash). This README is not a vault file and is never copied. The expected exports are in `../export-expected/`, worked out from table EX1 and the contract, not from an implementation.

**Byte rules.** LF, UTF-8 without BOM, NFC (names and content), one final newline, no trailing spaces except the hard break in `Pages/Plán zahrady.md`. Don't re-save the files in an editor. CRLF and BOM variants are made at runtime. Ids: `01JBEX1000…nn` (pages, media, others), `01JBEX1ZAH…nn` (Záhony), `01JBEX1RST…nn` (Rostliny).

## Notes

| Path | Content |
| --- | --- |
| `Pages/Plán zahrady.md` | Every block of EX1 except embedded notes and query blocks (they are in `Vložení` and `Dotazy`). 2 images (`Záhon.png` with width 300, `Řeka č. 2 (1)#.png` through a Markdown link, because `#` can't be in a wikilink) and 1 PDF. The link to 24 December has no note |
| `Pages/Jen text.md` | No files, links, comments, embeds or queries; `*` list, `__bold__`, two empty lines in a row |
| `Pages/Vložení.md` | Nine embeds: `Postup zalévání` full, its section `Večer`, its block `^ranni`; `Jana Zahradníková` (card, the type's default); `Nákup sazenic` as a link; `Kruh` (embeds `Vložení`: circular); `Hloubka 1` (→ 2 → 3 → 4, the fourth level is too deep); `Neexistující poznámka` (missing); `Stará zahrada` (in the trash) |
| `Pages/Postup zalévání.md` | Embedded; shows `Konev.png` in its section `Večer` |
| `Pages/Dotazy.md` | Nine query blocks, in the order of the table below |
| `Pages/Široká mapa.md` | One mindmap: 61 nodes, a root with 8 branches of 6, the first branch down to level 6 |
| `Pages/Dlouhá.md` | 40 chapters (`## Kapitola 1`…`40`, two paragraphs each), images in 5 (1200 × 400), 20 (300 × 900) and 34, a table of 120 rows in 12, a code line of 400 characters without spaces in 28 |
| `Pages/Chybí obrázek.md` | Embeds `Ztracený obrázek.png`, which doesn't exist |
| `Pages/Rozbitá hlavička.md` | Invalid YAML: an unclosed quote in `title` |
| `Pages/Dvě schémata.md` | `_attachments/a.png` twice and `_attachments/2026/a.png` once |
| `Projekty/Nový plot.md` | Every kind of property: select, date, checkboxes on and off, relation, multi-select, number; `Poznámka` has no value |

`Images/` and `PDFs/` have an object for each file but `Řeka č. 2 (1)#.png` (Tegg's own import would drop the `#`).

## Queries (`.tegg/queries/`, sorted by title, limit 50)

| Block | Query | Display | Results |
| --- | --- | --- | --- |
| 1 | `Záhony podle názvu` | List | 5 |
| 2 | `Všechny rostliny` | Table: Světlo, Výška | 75 |
| 3 | `Záhony podle světla` | List by Světlo: Slunce 2, Polostín 1, Stín 1, none 1 | 5 |
| 4 | `Tabulka podle světla` | Table by Světlo: Plocha | 5 |
| 5 | `Zeď záhonů` | Wall | 5 |
| 6 | `Zeď podle světla` | Wall by Světlo | 5 |
| 7 | `Graf záhonů` | Graph | 5 |
| 8 | `Obří záhony` | List | 0 |
| 9 | `Neexistující dotaz` | no such query | |

`Rostliny/Rostlina 01.md`…`75.md`: Světlo goes round Slunce, Polostín, Stín; Výška is 9 + the number.
