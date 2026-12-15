# Fixture `standard-convert/` and `standard-convert-expected/` (slice SM-3)

Synthetic vault for the conversion to standard Markdown (FR-FMT-14 AC-24, AC-28…AC-35 in `docs/acceptance/standard-markdown-writing.md`). Every name and text is invented (D-62). LF, UTF-8 without BOM, NFC, IDs `01JBSM2…CV01`…`CV14`. `standard-convert/` holds the notes before, `standard-convert-expected/` the exact bytes of every file the conversion writes; a file that is only in the first folder isn't written. Written by hand from SM3…SM5, never by the engine.

A test copies `new-empty/.tegg/`, then `standard-convert/`, then two media files: `trash-media/_attachments/záhon.png` as `_attachments/záhon.png` and `trash-media/_attachments/Rozpočet.pdf` as `_attachments/smlouva.pdf`. The two `README.md` aren't vault files. Don't open and re-save the files in an editor: spaces at line ends and missing last line breaks are part of the tests.

| File | What it holds | Converted |
| --- | --- | --- |
| `Pages/Cesta do Prahy.md` | Every old form of SM3 in one note, an indented list in the header, a link in a property | yes |
| `Pages/Zahrada.md` | The kept forms (missing and trashed target, highlight, code, note embed, foldable and unknown callout, query block), a callout whose title can't be a label (its link is converted), a property with several lines, one with quotes, a comment | yes |
| `Pages/Čajovna.md`, `Images/Záhon.md`, `PDFs/Smlouva.md`, `Tasks/Koupit lístky.md` | Only an old header | yes |
| `Tasks/Koupit lístky (2).md` | The same title as the note above, a link back | yes |
| `Daily/2026-12-06.md` | A link to a day without a note, in the same folder | yes |
| `Pages/Bez hlavičky.md` | No header, one link | yes |
| `Pages/Z Dokumentů.md` | Saved by Google Docs, one old link: cleaned and converted in one write | yes |
| `_templates/Page/Page.md` | A template, body only | yes (the one template) |
| `Pages/Hotová.md` | Already in the standard forms | no |
| `Pages/Rozbitá hlavička.md` | A header that isn't valid YAML | no, listed |
| `Pages/Spojená hlavička.md`, `Pages/Nadpis z hlavičky.md` | Headers Google Docs joined, in both captured shapes (`whole-note`, `inline-no-tags`) | no, listed |
| `.trash/Pages/Starý plán.md`, `.tegg/queries/Odkazuje na čajovnu.yml` | Old forms outside the conversion | no |

So 10 notes and 1 template are written.
