# QA review: slice EX-P (export on the phone)

Reviewer: `qa-reviewer` agent (D-61), 2026-12-28, on `8679b79` against `origin/main`. Read only; it ran nothing.
Verdict then: **not ready** (one blocker). All findings but two were fixed after it, as below. The fixes weren't reviewed again.

| # | Finding | Done |
| --- | --- | --- |
| B1 | A replaced document's only backup was deleted even when putting it back failed (AC-17) | The backup is in private storage, not the cache, and stays in that case; the user is told and offered it (D-3603 f) |
| S1 | A place that couldn't be checked counted as outside the vault (AC-15) | One on the phone's shared storage is refused; the storage services' own paths and `raw:`, `home:` and card ids are read; no known place is an error |
| S2 | No keep rules for the print page's bridge and `PdfFile` in the optimized release build | Added; an `Error` while printing is caught |
| S3 | A failed copy was silent once the sheet was closed | It always shows |
| S4 | No record of the red-test review | `ex-p-red-tests.md` |
| M1 | A provider that gives no time made an empty new file count as an old one | An empty file without a time counts as new |
| M2 | A cloud app can fail after the copy | What it has reported by then is an error; later errors can't be seen |
| M3 | The hidden page could reach all the app's handlers | Only its own host and the vault's media |
| M4 | Both WebViews share wry's client and its unsynchronized map | **Open**, minor |
| M5 | One folder that can't be removed stopped the sweep | The others are still removed |
| M6 | Every `Open` error said that no app opens the file | Only when that is so; otherwise `The file couldn't be opened.` |
| M7 | No real-app test of a longer file replaced; two messages without a contrast test | The first added, and a contrast test for the new message; **open** for the no-viewer and missing-files messages, which use the same styles |

**To check on the emulator before a release** (nothing of the Android side has run yet, only its type check): that the app may read the parent folders of its cache (`check_place` walks them; a denial would fail every export), `fr_exp_02_ac15_a_place_in_the_vault_is_refused (Download)`, the PDF of a WebView that is never attached, and the PDF from an optimized APK.

**Checked on the emulator, 2026-12-29** (Android 15, WebView 124, the test APK, which R8 optimizes like a release): the app reads the parent folders of its cache; a place in the vault is refused through both roots; the PDF prints from the WebView that is never attached. One bug found and fixed: the margins came out four times too wide and cut the text off, as the WebView reads them in points at any resolution; the print now uses 72 dpi, where both are the same. The test helper lets Android index a folder first, as the root Downloads hides files `adb` has just written.
