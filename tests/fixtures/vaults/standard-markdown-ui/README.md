# Fixture `standard-markdown-ui/` (slice SM-1)

Synthetic vault for the browser tests (L5, L5p) of FR-FMT-14 in `docs/acceptance/standard-markdown.md`. Hand-written (D-50); every name and text is invented (D-62). LF, UTF-8 without BOM, NFC. The tests copy `tests/fixtures/vaults/new-empty/.tegg/` into it. This README isn't a vault file.

Don't open and re-save the files in an editor: trailing spaces and a missing last line break are part of the tests.

| File | What it holds | Tests |
| --- | --- | --- |
| `Pages/Odkazy na dny.md` | Relative links to a day with a file (15 October 2026) and one without (16 October 2026), and `[[2026-10-16]]` | AC-3 |
| `Pages/Obrázky.md` | Standard images alone, with `\|32` as Tegg and as Docs write it, inside a line, and from a web address | AC-5 |
| `Pages/Rozpočty.md` | A PDF as an embed, as a standard link alone, and inside a sentence | AC-6 |
| `Pages/Popisky.md` | Per callout type: label with title, `[!type]` with title, label without title, `[!type]` without title | AC-7 |
| `Pages/Obyčejné citace.md` | Four quotes and a paragraph that only look like labels, and one real label | AC-7 |
| `Pages/Mapy.md` | The same two lists (bulleted as a spider, numbered) as a labelled map and as the old callout | AC-8 |
| `Pages/Nejsou mapy.md` | Two `**Mindmap**` paragraphs that are no map, and one real map | AC-8 |
| `Pages/Úpravy.md` | A labelled callout and a labelled map to edit | AC-9 |
| `Pages/Výlet z Dokumentů.md` | A note as Google Docs saves it: the Docs mark, escapes, a split callout, no last line break | AC-10 |
| `Pages/Hostitel.md` | Embeds the note above | AC-10 |
| `Pages/Telč.md`, `Daily/2026-10-15.md` | Link targets | |
| `Images/Věž.md`, `PDFs/Rozpočet akce.md`, `_attachments/` | The image (64 × 48) and the PDF (2 pages), copies of the files of `trash-media/` under new names | AC-5, AC-6 |
