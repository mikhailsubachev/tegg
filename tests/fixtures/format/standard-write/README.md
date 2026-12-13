# Writing standard Markdown: the shared corpus (FR-FMT-14)

Pairs of old text and the text Tegg writes for it (`docs/contracts/standard-markdown-writing.md`). Synthetic, written for this purpose (D-50). The expected texts were worked out by hand from the contract, not produced by the code. Byte-exact: spaces at the end of a line count, and `Windows.*.md` has CRLF and a BOM, so don't open and re-save these files in an editor.

| File | Holds |
| --- | --- |
| `cases.json` | `targets` (what each link leads to), `body` (texts without a header, one or more per row of SM3 and per rule), `links` (single links), `headers` (SM4), `notes` (the index of the files below) |
| `notes/<name>.old.md`, `notes/<name>.new.md` | whole notes. `Všechny formy` is written as `../google-docs/written-note.before.md`, the note edited once in Google Docs (AC-26) |

Read by `packages/doc/test/standard_*.ac.test.ts`.
