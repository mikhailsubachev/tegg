# SM-2 owner check (a converted note in Google Docs, Obsidian and on the phone)

slice: SM-2
checked by: owner (not yet run)

From `docs/acceptance/standard-markdown-writing.md` FR-FMT-14 AC-37: a note Tegg converted survives an edit in Google
Docs and reads the same in Obsidian and on the phone.
Below each item record pass, or each deviation as an issue number or "accepted". Don't use your own vault (D-62).

## Prepare

1. Make an empty folder outside the repository. Copy into it the contents of `tests/fixtures/vaults/new-empty`, then
   those of `tests/fixtures/vaults/standard-convert` (with its hidden folders, without `README.md`).
2. Copy `tests/fixtures/vaults/trash-media/_attachments/záhon.png` to `_attachments/záhon.png`, and
   `tests/fixtures/vaults/trash-media/_attachments/Rozpočet.pdf` to `_attachments/smlouva.pdf`.
3. Keep a copy of the folder, to compare with.
4. Open the folder in Tegg on the Mac.

## Converting

- [ ] Tegg asks `Convert notes to standard Markdown?` and says how many notes would change; before `Convert` the folder
      is the same as its copy
- [ ] After `Convert` the status says `Converted 11 notes` (ten notes and one template), and `Not converted` lists
      `Rozbitá hlavička`, `Spojená hlavička` and `Nadpis z hlavičky` with their reasons
- [ ] `Cesta do Prahy` looks as before in Tegg: links, picture, PDF, callouts, mindmap, properties
- [ ] Settings › Backups lists the backup `Convert notes to standard Markdown`

## Google Docs

- [ ] Upload `Pages/Cesta do Prahy.md` to Google Drive and open it with Google Docs: the links, both callouts and the
      mindmap's list are readable
- [ ] Type one word in the first paragraph, wait until Docs has saved, and put the saved `.md` file back in `Pages/`
- [ ] Tegg shows the note as before plus the word: the same properties, links, callouts and mindmap

## Obsidian (open the folder as a vault, reading view)

- [ ] The header shows as properties, with the tags `cestování` and `výlet`
- [ ] `Koupit lístky`, `nákup` and `Čajovna` open their notes, the picture shows
- [ ] The callouts show as quotes with a bold first line, the mindmap as a bold word above a list
- [ ] Closing Obsidian leaves `Pages/Cesta do Prahy.md` unchanged

## The phone (Tegg of the same version, the folder synced or copied to it)

- [ ] The phone doesn't ask about converting
- [ ] `Cesta do Prahy` shows its links, picture, callouts and mindmap, and a tap on `Čajovna` opens the note
- [ ] A word typed on the phone changes only that word in the file (and `modified`)

Deviations:

Result:
