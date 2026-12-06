# Overlay `sync/` (slice AND-4)

Synthetic overlay for `docs/acceptance/android-sync.md` ("Fixtures") and `docs/contracts/android-sync.md` §14.1:
built-in Google Drive sync on the phone. Hand-written (D-50); every name and text is invented (D-62). LF, UTF-8 without
BOM, NFC, one final `\n`; frontmatter `id`, `type`, `title`, `created`, `modified` in that order;
`created`/`modified` `2026-10-14T09:00:00+02:00`; ids `01JBAN4000000000000000S0nn`.

**How tests use it.** Copy `tests/fixtures/vaults/shell/`, then `new-empty/.tegg/`, then this folder (without this
README and `make-media.mjs`). No names clash. The L4s tests seed the fake remote's folder `My Drive/Tegg/sync` with the
same files and let the first run download them; `_attachments/mapa.png` then stays on Drive only (RA20's On demand).

| File | What it holds | What it tests |
| --- | --- | --- |
| `Pages/Výlet.md` | id `…S001`, `type: page`; `Plán cesty.`, `![[mapa.png]]`, `Rozpočet: [[Rozpočet výletu]]` | both-changed copies (FR-SYN-20 AC-2, AC-10), a Mac save (AC-4), moves (AC-9), the open note (FR-SYN-03 AC-46, AC-47), the image on demand (FR-VLT-03 AC-7, FR-ATT-01 AC-18) |
| `Pages/Rozpočet výletu.md` | id `…S002`; `Vlak 400 Kč.` | one side changed (FR-SYN-20 AC-1), deletes (AC-3), a rebuilt state with equal bytes (AC-7) |
| `Pages/Bez id.md` | no frontmatter; ten lines `Řádek 1.` … `Řádek 10.` | deletes against edits (FR-SYN-20 AC-3), a copy without `id` (FR-SYN-04 AC-17) |
| `Images/Mapa.md` | id `…S003`, `type: image`, `file: "[[mapa.png]]"`, `media-type`, `size: 41000`, `width: 600`, `height: 400` | the Image object of a not-downloaded file (FR-VLT-03 AC-6, FR-ATT-01 AC-18) |
| `_attachments/mapa.png` | 600 × 400 PNG, 41,000 bytes (`41 KB`), made by `make-media.mjs` (the PNG routine of `trash-media/make-media.mjs`) | attachments on demand |
| `.trash/Pages/Stará.md` | id `…S004`; `Stará poznámka.` | RA20: `.md` under `.trash/` syncs fully |
| `.tegg/pinned.yml` | `version: 1`, one pin: Výlet by `id` and path | a settings file changed on both sides (FR-SYN-04 AC-18, AC-19), the Mac's title rename updating it in place (FR-SYN-20 AC-4 (e)) |

Runtime items are made by the tests and never committed: `.tegg/types/kniha.yml` (FR-SYN-04 AC-19), a 3 MiB and a
120 MB attachment of seeded bytes, the round-trip corpus's runtime variants (FR-FMT-07 AC-42), NFD names
(FR-FMT-12 AC-20), the generated vault (`tools/gen-vault --seed 1 --small-images`).
