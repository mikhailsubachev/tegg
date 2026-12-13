# SM-1 owner check (the standard sample in Obsidian and VS Code)

slice: SM-1
checked by: owner (not yet run)

From `docs/acceptance/standard-markdown.md` FR-FMT-14 AC-16: a note in standard Markdown is understood by other apps.
Below each item record pass, or each deviation as an issue number or "accepted". Don't use your own vault (D-62).

## Prepare

1. Make an empty folder outside the repository with the folders `Pages`, `Tasks`, `Daily` and `_attachments`.
2. Copy `tests/fixtures/format/google-docs/standard-forms.before.md` to `Pages/Brno.md`.
3. Add the files it links to: `Tasks/my task.md`, `Pages/My page.md` and `Daily/2026-10-16.md` (any text), and any
   picture as `_attachments/Pasted image 20260102030405.png`.

## Obsidian (open the folder as a vault, reading view)

- [ ] The header shows as properties: `type`, `title`, `review`, `created`, `modified`, and `tags` with `travel` and `výlet`
- [ ] `my task`, `another page` and `16 October 2026` open their notes; so does `my task` inside the callout
- [ ] The picture shows
- [ ] The two callouts show as quotes with a bold first line, the mindmap as a bold word above a list
- [ ] Closing Obsidian leaves `Pages/Brno.md` unchanged (compare it with the sample)

## VS Code (open the folder, Markdown preview)

- [ ] The header shows as a table or is hidden; it isn't shown as text of the note
- [ ] The links open their notes
- [ ] The picture shows
- [ ] The callouts are quotes with a line break after the bold first line

Deviations:

Result:
