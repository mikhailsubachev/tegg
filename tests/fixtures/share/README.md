# Share fixtures (slice SH, FR-CAP-08)

Synthetic and hand-written (D-50). Criteria: [android-share.md](../../../docs/acceptance/android-share.md). Shapes: `spikes/android-share/FINDINGS.md`.

`vault/` is copied over a temporary copy of `../vaults/new-empty/`; it adds the type `Odkaz`, which has a `url` attribute. File bytes come from `../media/`.

| `shares.json` case | Finding, board frame | AC |
| --- | --- | --- |
| `text` | text share without link or title | AC-3, AC-21 |
| `page` | Chrome whole page, T4 | AC-4, AC-22 |
| `highlight`, `highlight-https-title` | Chrome highlight, T3, D-3550 | AC-5, AC-22 |
| `page-node` | AP-SH11 | AC-5 |
| `long-line` | D-3556 | AC-6 |
| `selection` | Chrome selection menu, E1 | AC-7, AC-23 |
| `bare-link` | AP-SH16 | AC-8 |
| `link-in-sentence` | AP-SH15 | AC-22 |
| `pictures`, `pdf`, `heic` | Google Photos and Files, P1, P2 | AC-9, AC-19, AC-24 |
| `text-and-picture` | E4, D-3549 | AC-10, AC-24, AC-25 |
| `one-unsupported` | P3, D-3551 | AC-28 |

Made by the tests at run time, not committed: files of 200 × 1024 × 1024 bytes and one byte more (AC-29), a 0-byte file (AC-28), CRLF and NFD forms of `text` (AC-3).
