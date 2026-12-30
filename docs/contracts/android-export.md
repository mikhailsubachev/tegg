# Slice EX-P Interface Contract (export one note on the phone)

- **Status:** written 2026-12-28, before the red tests (D-61), from `docs/acceptance/export.md` part two and D-3521, D-3602, D-3603. Board `MobileExport`.
- **Builds on** [v1-export.md](v1-export.md) §1–§4, §6.3 (the model, the writers, the files, the print page), which don't change, [android-phone.md](android-phone.md) §8.4 (the sheet), [android-sync.md](android-sync.md) §12.6 (files only on Drive).
- The Mac's six commands stay the Mac's (v1-export §5).

## 1. Commands (`app/src-tauri/src/shellexportphone.rs`, `#[cfg(mobile)]`)

They are in `commands::ANDROID` and `ANDROID_ONLY`, in this order after `share_done`, and in `capabilities/android.json`. None is a vault write for the sync worker.

| Command | Answer |
| --- | --- |
| `phone_export_make { name, format, note, text, files }`, format `md`, `zip`, `txt` | `{ id: number }`: the file `name` is made in the private cache; for `zip` v1-export §4's zip with `note` as the note's file name |
| `phone_export_pdf { name, doc: ExportDoc, properties, page }`, page `a4`, `letter` | `{ id: number }`; errors `Timeout`, `Io` |
| `phone_export_share { id }` | `null` once Android's share sheet was asked for |
| `phone_export_save { id }` | `{ name }`, the name the file got; `null` = cancelled; `{ kept: number }` = not saved, and the replaced file couldn't get its old bytes back: the `id` of its kept copy, for `phone_export_share`; errors `InVault`, `Io`. May be called again for the same `id` |
| `phone_export_open { id }` | `null`; opens the place of the last save; errors `NoHandler`, `NotFound` |

Errors are `{ kind, message }`. The page never gets or sends a path. An unknown `id` is `NotFound`.

## 2. Files

- Made at `<cache>/export/<n>/<name>` by `tegg_core::export::write_text`, `write_zip`, `place_pdf`. `name` must be one file name, else `NotFound`.
- `tegg_core::export::sweep(folder: &Path, older_than: Duration, now: SystemTime) -> io::Result<usize>` removes the direct subfolders of `folder` whose modification time is more than `older_than` before `now`, and says how many; a missing `folder` is `Ok(0)`; plain files and links in `folder` aren't touched, and a link isn't followed. Each `make` and `pdf` calls it first with one day.
- `tegg_app_lib::phone::export_refused(vault: &Path, paths: &[PathBuf]) -> bool`: whether one of the real places Android gave for a chosen document is in `vault`, by `check_place` (letter case, links and other mounts don't hide it). The storage services' own spellings (`/data/media/0/…`, `/mnt/…`) are first turned into `/storage/…`. A path that doesn't exist, or none, is not refused; one under `/storage` or `/mnt` that can't be checked is.

## 3. The Kotlin side (`NoteExport.kt`, plugin commands of `TeggStoragePlugin`; the page can't call them)

- `exportShare { path, mime }`: a `FileProvider` address, `ACTION_SEND` in a chooser with read access, Tegg's own `ShareActivity` excluded.
- `exportPick { name, mime }`: `ACTION_CREATE_DOCUMENT`; `{ uri, name, paths, made }` or `{ cancelled: true }`. `paths`: the document's real places, from its open file and from its document id. `made`: Android made the file just now, so it is empty and may be removed. A document of the phone's own storage without any known place is an error, not a save.
- `exportCopy { path, uri, made, keep }`: the bytes of `path` into the document. On a failure a `made` one is deleted, another gets its old bytes back, which were copied to `keep` first (`<files>/kept-exports/<n>/<name>`, not the cache, which Android may empty). `keep` is deleted once the document is whole; if putting the bytes back fails too, it stays and the error is `Kept`.
- `exportDrop { uri }`: deletes a `made` document (the `InVault` case).
- `exportOpen { uri, mime }`: `ACTION_VIEW` with read access; `NoHandler`.
- `exportPdf { input, title, page, to }`: `input` is `export_page_get`'s answer as JSON. A second `WebView`, never shown, loads `export.html` through the app's own request handler and nothing else; the page takes its input from `window.TeggExport.input()` and answers `window.TeggExport.ready(ok)` in place of the two commands of v1-export §5. Then the WebView's own print adapter writes the PDF into `to`, without a dialog: ISO A4 or NA Letter, margins of 20 mm less a rounding reserve. It is destroyed in every case. No answer in 30 s is `Timeout`; a print of over 60 s is `Io`.
- Media types: `text/markdown`, `application/zip`, `text/plain`, `application/pdf`.

## 4. UI (`app/ui/src/phone/ExportSheet.tsx`)

- In `More actions`, `menuitem` `Export…` with `data-command="note.export"`, directly before `Move to trash` (last of the commands in a read-only note), disabled as on the Mac (v1-export §6.1).
- `Sheet` `Export note`: `radiogroup` `Format` with three `radio` buttons (`aria-checked`, the description through `aria-describedby`; `data-command="phone.export.format:<md|txt|pdf>"`), `switch` `Include properties` (`phone.export.properties`), for PDF `radiogroup` `Page size` with the radios `A4`, `Letter` (`phone.export.page:<a4|letter>`), and the buttons `Share…` (`phone.export.share`), `Save…` (`phone.export.save`).
- Order after a button: the note's save (as v1-export §6.1), `buildExport`, `phone_export_make` or `phone_export_pdf`, then `phone_export_share` or `phone_export_save`. Meanwhile the sheet's controls are disabled and `role="status"` reads `Exporting…`. Closing the sheet meanwhile stops before the next step.
- `null` from `phone_export_save`: the sheet stays with its choices. `InVault`: `role="alert"` in the sheet with `Choose again…` (`phone.export.again`), which calls `phone_export_save` again with the same `id`. Any other error, also when the sheet was closed after the file window opened: the sheet closes and `role="alert"` `The note couldn't be exported.` with `Dismiss` shows.
- Done after `Save…`: `div.phone-notice[role=status]` `Exported to {name}`, the missing-files sentence, `Open` (`phone.export.open`) and `Dismiss`; gone after 20 s, but stays while files are missing. `Open` that fails for another reason than `NoHandler` says `The file couldn't be opened.` `{ kept }`: `role="alert"` with `export.kept`'s text, `Share…` (`phone.export.kept`) for the kept copy, and `Dismiss`. After `Share…`: only the missing-files sentence with `Dismiss`, if there are any.
- **Files only on Drive:** before the writers run, `withoutRemote(doc: ExportDoc, remote: { path: string }[]): ExportDoc` (`app/ui/src/export/remote.ts`) gives the document with every target of kind `file` whose path is in `remote` as `missing`, in the note, its embeds at any depth and the object's own file; the paths are compared in NFC, and `doc` isn't changed. `remote` is the sync state's `remoteOnly`.

## 5. Tests

- **Fake core** (`app/ui/test/fake-export.ts`): §1's commands on the phone, with `FakeOptions.export`: `pick` answers `phone_export_save` in turn (a name, `null`, `InVault`), then the made name; `fail` fails `phone_export_make` and `phone_export_pdf`; `failCopy: true` fails `phone_export_save` with `Io`; `keepOld: true` makes it answer `{ kept }`; `holdSaveMs` holds it; `noViewer: true` fails `phone_export_open` with `NoHandler` (`'Io'`: with that); `holdMs` holds the two that make. None is a vault write.
- **LA** (`app/e2e-android/android_export.ac.test.ts`): the share sheet and the file window are Android's own, driven by `uiautomator`.
