# Acceptance Criteria: Built-in Google Drive sync on the phone (slice AND-4)

See [README](README.md) for conventions. Slice **AND-4 "Built-in Google Drive sync"** of the Android MVP (D-2000…D-2012; plan `docs/plans/android-mvp-plan.md` §3.4 stage 2, §5, §6, §7, §8). AND-1…AND-3 are built ([android-shell.md](android-shell.md), [android-phone.md](android-phone.md), [android-edit.md](android-edit.md)): the phone opens a vault in shared storage that a separate Drive sync app keeps in step (D-2001, D-2004). AND-4 makes that app unnecessary:
- a new platform-neutral crate `tegg-sync` (AR-03): a sync engine behind a remote interface (AR-04), with Google Drive as the first adapter and a peer adapter possible later (plan §8);
- the vault stays a real local folder; sync is a separate step that brings the folder and the Drive folder together, file by file, matched by path (plan §3.4);
- sign-in to the owner's own Google Cloud project with the full `drive` scope (D-2005), and the token kept out of the vault;
- the existing conflict rules (FR-SYN-20, NFR-REL-02): nothing is overwritten silently, both versions are kept, the Conflicts view lists them;
- attachments on demand, Settings › Sync, a status line, the Conflicts view's sync rows (board `Mobile` section 4, Y1…Y3);
- network calls as the second allowed exception to NFR-SEC-01: opt-in, Google's API hosts only (D-2002).

**Changed, 2026-12-12 (D-3120…D-3132, [android-menu.md](android-menu.md)):** "the drawer" here is now the Menu page.

**Status: approved, 2026-12-04** (owner: "Approve all"). AP-2200…AP-2232 (end of this file) are decided as proposed (D-2700…D-2732, BRD v1.350): AP-22nn is D-27nn, the same last two digits. A criterion that names an AP follows its **proposal**, which is now that decision. The names used here (`tegg-sync`, `Remote`, `Transport`, `MemRemote`, `DirRemote`, `StubTransport`, the `sync_*` commands, the `sync.*` ids and keys, `settings/sync`, `TEGG_TEST_REMOTE`, `google-oauth.properties`) were proposals for the contract `docs/contracts/android-sync.md`, now accepted (2026-12-06, CP-1…CP-24 → D-2733…D-2756, BRD v1.351). **AC fixes after the contract (D-2733…D-2756)** are applied in place; the list is at the end of "Changes that follow the approval".

**Sources of the screens.** The owner's board `Mobile` (and `MobileDark`), section 4 "Sync (AND-4)": Y1 Settings › Sync, Y2 Conflicts, Y3 the syncing status line. There is no Y4…Y6. Board text is design input only; all its content is invented.

## Prerequisites

Found while writing these criteria. Each blocks a later step, not the approval of this file.
- **OC-4 ran on 2026-12-05/06, steps A…G** (`qa/manual/and-4-oc4-guide.md` § Results); step H, the 8-day sign-in check, is still open (D-2752). The text below is the state before it: **OC-4 never ran (AP-2200).** `qa/manual/and-1-checklist.md` OC-4 is unchecked and spike AND-0 item 7 is open (`spikes/android/FINDINGS.md`). Nothing about the Drive API in this file was checked against Google. OC-4 must run before the contract's Drive section and before the red tests, as OC-2 did for AND-3 (D-2500, D-2526). It runs on a test Drive folder holding a copy of a generated vault, never the real vault (D-62). AP-2200 lists what it must record.
- **The owner's Google Cloud project and OAuth client don't exist yet.** An Android OAuth client is bound to the package name and the signing certificate, so it needs the release keystore (D-2021) first. The client ID is kept outside the repository (AP-2201).
- **AND-1's OC-1 never ran.** There are still no phone timings for D-2010, so AND-4's speed criteria are report-only bounds (AP-2227).
- **AND-2's owner checks aren't recorded:** there is still no `qa/manual/and-2.md` (OC-5…OC-7, FR-UX-01 AC-9).
- **AND-3's owner checks are open** in `qa/manual/and-3.md`: FR-UX-01 AC-10 (design review), OC-8 (Gboard), OC-9 (edits reach the Mac with the sync app, and the copy name), OC-10 (AND-1's OC-1…OC-3 on the release APK). They run on the first released APK (D-2042, D-2522). OC-9 is the baseline that AND-4's own two-device check (OC-12) replaces.

**Scope.**
- **The engine:** FR-SYN-20 (incremental Drive sync, the conflict rules), FR-SYN-21 (one sync route per vault), AR-04 (the remote interface), AR-03 (a platform-neutral crate).
- **Data safety:** FR-SYN-02, FR-SYN-03 / NFR-REL-02, FR-SYN-04, FR-SYN-06, FR-SYN-07, FR-FMT-07, FR-FMT-12, FR-STO-07.
- **Setting up and files on demand:** FR-VLT-01, FR-VLT-03, FR-ATT-01.
- **Security and release:** NFR-SEC-01, AR-08.
- **Screens:** FR-SET-01 (Settings › Sync), FR-UX-07 (the status line), FR-SYN-04 (Conflicts rows), FR-UX-03, FR-UX-08, FR-UX-05, NFR-OTH-02, FR-UX-01.
- **Speed:** NFR-PERF-08, report-only on the emulator (D-2010).

Reference tables RA20…RA27 continue AND-3's RA14…RA19.

**Out of scope.**
- **Not in this version (plan §8):** sync while Tegg is closed (no scheduled work; the service of D-2812 lives only while a run that started in the app is going), built-in sync on the Mac (FR-SYN-21: the Mac keeps the Drive desktop client), Dropbox and iCloud API sync (FR-SYN-20, FR-SYN-22), peer-to-peer sync (a second adapter later), shared drives and "Shared with me" folders (AP-2209).
- **Not in AND-4 (proposed):** pairing an existing local vault with Drive by uploading it (AP-2209), a Wi-Fi-only switch (AP-2229), opening Google Docs or other Drive-only items (AP-2210), selective sync of notes.
- **Still not on the phone (D-2007, D-2006):** bulk jobs, except renaming a note in a vault with built-in sync (D-3601, § "Renaming a note on the phone"). A rename on the Mac reaches the phone as Drive's files.
- **Phone performance targets** (D-2010): AND-4 reports numbers and bounds defects only (AP-2227).

**Risk tiers** (test-strategy §3).
- **T1, data loss.** Every write the engine makes, on either side: a download over a file the phone changed, an upload over a file the Mac changed, a delete that follows a change, a delete read from a half-finished first download, a not-downloaded attachment read as deleted, a run killed half-way, an autosave racing a download, a conflict copy that is never listed, a `.tegg/` copy loaded as settings.
- **T2, silently wrong data.** A file shown as up to date when it isn't, a duplicate on Drive that hides a version, a name changed by normalisation, a link to a not-downloaded attachment shown as broken, a count or status that lies, a token that leaks.

These criteria are marked **(T1)** or **(T2)**. The rest is T3/T4.

**Test layers.** As in [android-edit.md](android-edit.md) (L0, L1, L4, L5p on WebKit and Chromium, XC, APK, LA on the emulator, manual), with these additions. **No test touches the network or a Google account** (D-60, D-62, plan §5).

| Tag | Layer |
| --- | --- |
| L4s | **The sync suite:** Rust integration tests of `tegg-sync` (`crates/tegg-sync/tests/ac_*.rs`) on the Mac host. The vault is a temporary copy of the fixture (`LocalFs`) or a `MemFs`; Drive is `MemRemote`, an in-memory fake with Drive's semantics (file IDs, parents, names that may repeat, `md5Checksum`, revisions, `trashed`, a change list with page tokens), a request log, a fake clock, and fault injection (a failure at the k-th call, a hook between two steps, a simulated crash that drops the engine's memory) (AP-2206) |
| L1d | **The Drive adapter:** the adapter's requests and its parsing of responses, run against `StubTransport`, which replays synthetic Drive JSON from `tests/fixtures/sync/drive/` and records every request. No socket is opened (AP-2205, AP-2206) |
| L2 | Property tests (TS-L2): a fixed seed plus one new seed per push, more cases nightly |
| LA (sync) | The test APK with `TEGG_TEST_REMOTE=<private dir>` in `test-env.json`: the shell uses `DirRemote`, a folder-backed fake in the app's private storage with its own change journal and request log, and a fake signed-in account `test@example.invalid`. Tests change "Drive" through `run-as` (AP-2206). The test APK still has no `INTERNET` permission, so NFR-SEC-01 AC-3's monitor keeps holding for the whole run |
| manual | The owner, on the owner's phone and Mac, recorded in `qa/manual/and-4.md` |

**Words used in the criteria.**
- **Drive** in a criterion is the fake remote of the layer (`MemRemote`, `DirRemote` or the stub's replies), except in owner checks.
- **The record** of a path is the sync state's entry: the Drive file ID, Drive's `md5Checksum` and size, and the local BLAKE3 hash and size, all at the last time both sides were in step.
- **Changed since the last sync** means the bytes differ from the record. A changed mtime with the same bytes is not a change (D-175).
- **A settled run** is a run that ended with nothing left to transfer.
- **Untouched** and **zero writes** are AND-2's definitions. **Zero transfers** means the request log has no upload, download, trash, move or create request.

**Fixtures.** Existing fixtures are reused; one overlay and one set of Drive replies are new. Both are described here and written byte-exact with the red tests (D-50, D-62):
- `shell/` + `new-empty/.tegg/` (AND-1's objects), the round-trip corpus `tests/fixtures/format/roundtrip/`, `conflicts/`, and the generated vault `tools/gen-vault --seed 1 --small-images`.
- **New overlay `tests/fixtures/vaults/sync/`**, copied on top of `shell/` + `new-empty/.tegg/` (no names clash). Ids `01JBAN4…S0nn`; LF, NFC, UTF-8 without BOM; `created` and `modified` `2026-10-14T09:00:00+02:00`.
  - `Pages/Výlet.md` (`type: page`, `title: Výlet`): `Plán cesty.`, `![[mapa.png]]`, `Rozpočet: [[Rozpočet výletu]]`.
  - `Pages/Rozpočet výletu.md`: `Vlak 400 Kč.`
  - `Pages/Bez id.md`: no frontmatter, ten lines `Řádek <n>.`
  - `Images/Mapa.md`: `type: image`, `file: "[[mapa.png]]"`.
  - `_attachments/mapa.png`: 600 × 400 px, made by `trash-media/make-media.mjs`'s routine.
  - `.trash/Pages/Stará.md`: `Stará poznámka.`
  - `.tegg/pinned.yml`: Výlet by `id`.
- **New `tests/fixtures/sync/drive/`**: synthetic Drive API replies in Drive's published shapes, adjusted after OC-4: `about.json` (user `test@example.invalid`), `start-page-token.json`, a vault folder listing in two pages, change pages for one Mac save in each shape of FR-SYN-20 AC-4, a Google Doc, a shortcut, two files with one name, a name in NFD bytes, a name holding `/`, and the errors 401, 403 `rateLimitExceeded`, 403 `storageQuotaExceeded`, 404, 429, 500, an invalid page token, a token refresh and `invalid_grant`. The test tokens are the obviously fake strings `ya29.TEST-ACCESS` and `1//TEST-REFRESH`.
- **Runtime items** are named where they are used (a 3 MiB and a 120 MB attachment of seeded bytes, never committed).
- **Clock:** `2026-10-14T12:00:00+02:00`, Europe/Prague, region `cs`.

---

## Reference tables

### RA20. What syncs (plan §3.4; AP-2210, AP-2211, AP-2212)

Paths are vault-relative, compared in NFC and case-folded (FR-FMT-12, AP-2218).

| Class | Paths | On the phone |
| --- | --- | --- |
| Full | every `.md` file outside `.trash/` (notes, `_templates/`); every file under `.tegg/`; every `.md` file under `.trash/` | always downloaded and uploaded |
| On demand | every other file outside `.tegg/` and `.trash/`: `_attachments/**`, any other non-Markdown file | recorded, downloaded when a note shows it or with `Download all attachments` (FR-VLT-03 AC-6, AC-7); never larger than 100 MB without a tap (AP-2212) |
| Never downloaded | non-Markdown files under `.trash/` | recorded only (the phone has no Trash page, plan §8) |
| Ignored, not counted | `*.tegg-tmp`, hidden folders other than `.tegg/` and `.trash/` (`.obsidian/`, `.git/`), `.DS_Store`, `Icon\r`, `desktop.ini`, `~$*` | never downloaded, uploaded, changed, moved or trashed on either side |
| Not syncable, listed | Drive items without file content (`application/vnd.google-apps.*`: Docs, Sheets, Slides, Forms, Drawings, shortcuts, …); names a phone file can't have (holding `/` or NUL, longer than 255 UTF-8 bytes, `.` or `..`, or equal to a sibling folder's name) | as ignored, and listed in Settings › Sync as `<n> items Tegg doesn't sync` (AP-2210). A shortcut is never followed |

### RA21. When a run starts (plan §3.4; AP-2224)

| Trigger | Runs | With `Sync on start and after saving` off |
| --- | --- | --- |
| The vault opens (cold start, switch) | a full run | no |
| The app returns to the foreground | a full run | no |
| A vault write by the phone | a full run 5 s after the last write | no |
| Every 5 minutes while the app is in the foreground | a full run | no |
| The app goes to the background (`hidden`), with uploads pending | an upload-only run, after FR-EDT-08 AC-14's flush; under the service when Android allows it (D-2812) | no |
| `Sync now` (Settings › Sync, the status line's settings page) | a full run | yes |

One run at a time per vault. A trigger during a run queues exactly one more run. Only the open vault syncs (AP-2232). A run that is going when the app goes to the background keeps going under a foreground service until it ends (D-2812, AC-17). Nothing starts while the app is in the background or closed: no scheduled work, no alarm, no boot receiver, and the service lives only as long as a run.

### RA22. What a run does with a path (plan §3.4; FR-SYN-20; AP-2214…AP-2219)

"Changed" and "deleted" are measured against the record. A run first flushes the open note's pending edit (as `hidden` does), so the editor's text is on disk before it compares.

| # | On the phone | On Drive | Result |
| --- | --- | --- | --- |
| D1 | unchanged | unchanged | nothing: no content read, no request beyond the change list |
| D2 | changed | unchanged | upload: an update of the same Drive file |
| D3 | unchanged | changed | download: temp file, base check, rename (FR-SYN-02 AC-18) |
| D4 | changed | changed, same bytes | the record is updated; zero transfers |
| D5 | changed | changed, other bytes | **both changed:** the phone's version stays in place; Drive's version is written beside it as `<stem> (conflict <YYYY-MM-DD HH-mm>).<ext>` (AP-2214; under `.tegg/`, AP-2215); the copy is uploaded first, then the phone's version updates Drive's file; listed in Conflicts; the open note shows the banner (AP-2219) |
| D6 | deleted | unchanged | the Drive file is trashed (`trashed: true`, never a permanent delete; AP-2216) |
| D7 | deleted | changed | Drive's version is downloaded back to the path; listed `Changed elsewhere, deleted on this phone` |
| D8 | unchanged | deleted | the local file is deleted in the run that sees the delete, after that run's downloads (D-2735: no wait) |
| D9 | changed | deleted | in the run that sees the delete: the phone's file stays and is uploaded as a new Drive file at the same path; listed `Deleted elsewhere, changed on this phone`. If that run also sees a Drive file at the path, D5 applies instead (D-2735) |
| D10 | deleted | deleted | the record is dropped |
| D11 | new | absent | upload as a new Drive file, after checking the Drive folder for a file of that name (a create cut short may have made it) |
| D12 | absent | new | download (Full class) or a record only (On demand, Never downloaded) |
| D13 | new | new, same bytes | a record; zero transfers |
| D14 | new | new, other bytes | as D5 |
| D15 | on demand, not downloaded | any | never a local delete or change; Drive's changes update the record only |
| D16 | no record (first run of a pairing, state lost) | both present | same bytes: a record; other bytes: as D5 |
| D17 | no record | only one side | copied to the other side; **nothing is deleted or trashed anywhere** |

A move transfers zero bytes (AP-2221, D-2737): a Drive move or rename of a recorded file ID is a local rename, whatever its bytes (the content rules then apply at the new path); on the phone, a file that disappears at one path while the same bytes appear at another in the same run is a Drive move of the same file ID.

### RA23. Settings › Sync (board Y1; FR-SET-01 AC-15, AC-16; AP-2226, AP-2228)

`settings` gains the row `Sync` after `Vault`; it opens `settings/sync` (Android only).

| Part | Content |
| --- | --- |
| Vault in shared storage | Only the text `sync.sharedVault` (FR-SYN-21 AC-1); no sign-in, no switches |
| Status card | The status's icon and title (RA24); the line `Last synced at {time} · {count} files` (time in the Date & time setting, with the date when not today; `{count}` = paths with a record on both sides); `Sync now` |
| Extra lines, only when not 0 | `{count} attachments not downloaded`; `{count} items Tegg doesn't sync` (a button that opens the list of names and kinds, `settings/sync/skipped`); `{count} changes aren't on Google Drive yet` |
| `Google Drive` | the signed-in account's email, from Drive's `about.get` (user content) |
| `Drive folder` | `My Drive/<path>` of the paired folder, by folder ID, so a rename on Drive shows here (AP-2230) |
| Switch `Sync on start and after saving` | on by default; off leaves only `Sync now` (RA21) |
| Switch `Download all attachments` | off by default (FR-VLT-03 AC-7) |
| Text | `sync.explain` |
| `Sign out of Google` | FR-SET-01 AC-16 |
| `Remove from this phone` | FR-SET-01 AC-16 (AP-2228) |

The switches are machine-local (the sync state, FR-STO-07 AC-18); nothing on this page writes the vault.

### RA24. Sync statuses (boards Y1, Y3; FR-UX-07 AC-19; AP-2225, AP-2226)

| Status | Card title (Y1) | Status line below the app bar (Y3) |
| --- | --- | --- |
| Up to date | `Up to date` | none |
| Syncing | `Syncing {count} files…`; `{count}` counts down | none; `Syncing` beside `Save state` in a note's title line while files move (D-3592, D-3593) |
| Offline | `Offline` with `sync.offlineText` | none |
| Retrying | `Google Drive is busy. Tegg will try again.` | none |
| Automatic sync off | `Automatic sync is off` | none |
| Needs sign-in | `Sign in to Google again` with a `Sign in` button | `Sign in to Google again`, until signed in |
| Folder gone | `The vault's Drive folder can't be found` | the same, until resolved |
| Drive full | `Google Drive is full` with `sync.fullText` | the same, until an upload succeeds |
| Signed out | `Signed out` with `Sign in` | none |
| Deletions held (D-2792) | `{count} files would go to Drive's trash` with `Move to Drive's trash` and `Download them again` | the same, until resolved |

A tap on the status line, or on a note's `Syncing`, opens `settings/sync`. There is no sync icon in the app bar (AP-2225).

### RA25. Conflicts after AND-4 (board Y2; FR-SYN-04 AC-17, AC-18; AP-2214…AP-2216, AP-2231)

`conflicts` keeps AND-2's and AND-3's pairs and adds the engine's rows. The app bar's subtitle is `{count} notes need a choice`; below the list, `Nothing was overwritten. Open a note to compare the two versions and keep one, or both.`

| Kind | Made by | Row's second line | Choices |
| --- | --- | --- | --- |
| Both changed | D5, D14, D16, FR-SYN-20 AC-5, AC-10 | `Changed on this phone and elsewhere · {time}` | AND-3's pair actions: `Keep this version` per version, `Merge…` (FR-SYN-04 AC-14, AC-15) |
| Deleted elsewhere | D9 | `Deleted elsewhere, changed on this phone · kept` | `Keep`, `Move to trash` |
| Deleted here | D7 | `Changed elsewhere, deleted on this phone · kept` | `Keep`, `Move to trash` |
| Settings file | D5 under `.tegg/` | `Settings file changed on this phone and elsewhere` | `Compare`, `Keep this version` per version |

No text names a device (D-2510). `{time}` is when the phone found the conflict. Every row stays until a choice, also after a restart (the sync state), whatever the files' `id`s or similarity.

### RA26. Routes, commands and controls (proposals for the contract)

- **Routes (Android only):** `settings/sync`, `settings/sync/skipped`, `sync/setup` (FR-VLT-01 AC-30).
- **IPC (Android only):** `sync_state` → the status, counts, account, folder, switches; event `sync:status`; `sync_now`; `sync_sign_in` (opens the browser, AP-2202); `sync_folders { parent? }` → Drive folders, each with `isVault`; `sync_pair { folderId, name }`; `sync_settings_set`; `sync_sign_out`; `sync_fetch { path }` (an attachment now); `sync_remove_vault`; `sync_conflict_keep { path, version? }`; `sync_signal { signal }` and `sync_preview { folderId }` (D-2747). None is registered on the desktop (AR-03 AC-9's lists).
- **Control ids (FR-UX-03 AC-58's rule):** `sync.now`, `sync.signIn`, `sync.signOut`, `sync.auto`, `sync.allAttachments`, `sync.skipped`, `sync.remove`, `sync.open` (the status line), `sync.setup` (the chooser), `sync.useFolder`, `sync.start`, `attachment.download:<n>`, `phone.conflict.keepFile:<n>`, `phone.conflict.trashFile:<n>`.

### RA27. Strings (catalog keys, English text; NFR-OTH-02)

Proposals for the contract. `{count}` messages use plural forms (D-133); `{time}`, `{name}`, `{size}`, `{email}` and folder paths are user content or formatted values.
- `sync.title` `Sync` · `sync.setup` `Sync a vault from Google Drive` · `sync.signIn` `Sign in to Google` · `sync.chooseFolder` `Choose the vault's folder on Google Drive` · `sync.teggVault` `Tegg vault` · `sync.useFolder` `Use this folder` · `sync.vaultName` `Vault name` · `sync.start` `Sync` · `sync.firstRun` `{count} files will be downloaded. Attachments download when a note that shows them opens.`
- `sync.upToDate` `Up to date` · `sync.syncing` `Syncing {count} files…` · `sync.short` `Syncing` · `sync.offline` `Offline` · `sync.offlineText` `Changes stay on this phone until Tegg can reach Google Drive.` · `sync.retrying` `Google Drive is busy. Tegg will try again.` · `sync.paused` `Automatic sync is off` · `sync.signInAgain` `Sign in to Google again` · `sync.folderGone` `The vault's Drive folder can't be found` · `sync.full` `Google Drive is full` · `sync.fullText` `Changes stay on this phone until there is space on Google Drive.` · `sync.signedOut` `Signed out`
- `sync.last` `Last synced at {time}` · `sync.files` `{count} files` · `sync.notDownloaded` `{count} attachments not downloaded` · `sync.skippedCount` `{count} items Tegg doesn't sync` · `sync.pending` `{count} changes aren't on Google Drive yet`
- `sync.now` `Sync now` · `sync.account` `Google Drive` · `sync.folder` `Drive folder` · `sync.auto` `Sync on start and after saving` · `sync.allAttachments` `Download all attachments` · `sync.explain` `Attachments download when a note that shows them opens. Sync runs only while Tegg is open. Tegg talks only to Google Drive.`
- `sync.signOut` `Sign out of Google` · `sync.signOutConfirm` `Sign out of Google? This phone keeps the vault. Sync stops until you sign in again.` · `sync.remove` `Remove from this phone` · `sync.removeConfirm` `Remove “{name}” from this phone? The vault stays on Google Drive.` · `sync.removeRefused` `{count} changes aren't on Google Drive yet. Sync first.`
- `sync.sharedVault` `Built-in sync works for vaults that Tegg keeps in its own storage. Set one up from Google Drive in the vault chooser.` · `sync.privateNote` `This vault lives in Tegg's own storage. Uninstalling Tegg or clearing its data removes it from this phone.`
- `attachment.notDownloaded` `{name} · {size} · Not downloaded` · `attachment.download` `Download` · `attachment.downloadSize` `Download ({size})` · `attachment.offline` `Available when online`
- `conflicts.count` `{count} notes need a choice` · `conflicts.footer` `Nothing was overwritten. Open a note to compare the two versions and keep one, or both.` · `conflicts.sync.both` `Changed on this phone and elsewhere · {time}` · `conflicts.sync.deletedElsewhere` `Deleted elsewhere, changed on this phone · kept` · `conflicts.sync.deletedHere` `Changed elsewhere, deleted on this phone · kept` · `conflicts.sync.settings` `Settings file changed on this phone and elsewhere` · `conflicts.keep` `Keep` · `conflicts.trash` `Move to trash`
- `phone.conflict.syncText` `This note changed on this phone and elsewhere. Both versions are kept until you choose.`

---

### FR-SYN-20 Built-in Google Drive sync on the phone

- **AC-1** **One side changed (RA22 D2, D3, D11, D12; T1).** On `sync/` with `MemRemote`, after a settled run:
  - Tegg saves `Vlak 450 Kč.` in Rozpočet výletu. The next run makes one upload, an update of the same Drive file ID (not a new file), and zero downloads. Drive's bytes equal the phone's.
  - Drive's `Pages/Výlet.md` gets new bytes. The next run makes one download and zero uploads, and the local file equals Drive's bytes.
  - A new `Quick Notes/Nákup.md` on the phone becomes one new Drive file with the NFC name `Nákup.md` in Drive's existing `Quick Notes` folder.
  - A new Drive folder `Projekty` with `Plán.md` becomes local `Projekty/Plán.md`.
  - After each case, one more run makes zero transfers (FR-SYN-06 AC-60).

  *(L4s)* Test: `fr_syn_20_ac1_one_side_changed`
- **AC-2** **Both changed: both versions are kept (RA22 D4, D5, D13, D14; AP-2214; T1).** Since the last sync, Výlet became `Plán cesty vlakem.` on the phone and `Plán cesty autem.` on Drive. Výlet isn't open.
  - `Pages/Výlet.md` keeps the phone's bytes.
  - `Pages/Výlet (conflict 2026-10-14 12-00).md` holds Drive's bytes exactly, with Výlet's `id`.
  - In the request log, the copy's upload comes before the update of Drive's `Výlet.md`. Afterwards Drive holds both files with these bytes, and Drive's revision before the update holds `Plán cesty autem.`.
  - `conflicts` lists the pair (FR-SYN-04 AC-17).
  - Both files new on each side with other bytes (D14) give the same result. The same bytes on both sides (D4, D13) give a record and zero transfers, with no copy.
  - A second run makes no second copy and zero transfers.

  *(L4s)* Test: `fr_syn_20_ac2_both_changed_keeps_both`
- **AC-3** **Deletes on either side (RA22 D6…D10; AP-2216; T1).**
  - Rozpočet výletu unlinked on the phone (the test's own delete, unchanged on Drive): Drive's file gets `trashed: true`. No request in any test of this file is a permanent delete (`files.delete`, `emptyTrash`), and the Drive adapter has no code path that sends one (L1d, over every request the adapter can build).
  - Drive trashes `Pages/Bez id.md`, unchanged on the phone: the next run deletes it (D-2735). Nothing else changes.
  - Drive trashes it, but the phone changed it: the next run keeps the phone's file and uploads it as a new Drive file `Pages/Bez id.md`; `conflicts` lists `Deleted elsewhere, changed on this phone · kept`. When that run also sees a new Drive file at the path, D5 applies instead.
  - The phone deletes it, but Drive changed it: Drive's version is downloaded back to `Pages/Bez id.md`; `conflicts` lists `Changed elsewhere, deleted on this phone · kept`.
  - Gone on both sides: the record is dropped, zero transfers.
  - Every local delete goes through the vault with the record's version as base: a file changed meanwhile is not deleted (D9 applies).

  *(L4s; L1d)* Test: `fr_syn_20_ac3_deletes_on_either_side`
- **AC-4** **One save on the Mac is one change (AP-2217; OC-4; D-2735, D-2739; T1, T2).** Drive reports one Mac save of `Pages/Výlet.md` in each of these shapes (fixtures `tests/fixtures/sync/drive/`; OC-4 saw only (a) for a save and (e) for a title rename):
  - (a) an update of the same file ID;
  - (b) the old file trashed and a new file ID with the same name, in one change page;
  - (d) a new file `.Výlet.md.tegg-tmp`, then renamed to `Výlet.md`, with the old `Výlet.md` trashed;
  - (e) a title rename on the Mac: a new file ID at `Pages/Výlet 2.md` and the old `Pages/Výlet.md` trashed, the create listed first, once in one change page and once split over two runs.

  In each:
  - in (a), (b) and (d) the phone ends with one `Pages/Výlet.md` holding the new bytes, replaced by one rename; it is never deleted and created again, and there is no conflict copy;
  - in (e) the phone ends with `Pages/Výlet 2.md` and without `Pages/Výlet.md`; the new file is down before the old one is deleted (in the split case, a run may end with both until the next run); no conflict copy; an open Výlet follows by `id` (AND-3 FR-SYN-03 AC-43);
  - when the new bytes equal the phone's, nothing is downloaded;
  - the record points to the new file ID, so the phone's next edit updates that file, never the trashed one;
  - the temp file is never downloaded (RA20).

  With Výlet open and no unsaved edit, the editor reloads once, in place (AND-3 FR-SYN-03 AC-40). *(L4s; L1d for the change pages; L5p for the reload)* Test: `fr_syn_20_ac4_one_mac_save_is_one_change`
- **AC-5** **Two files with one name on Drive (AP-2218; T1, T2).** In Drive's `Pages/`:
  - two files `Zápis.md`, A created before B, no record: `Pages/Zápis.md` follows A; B's bytes become `Pages/Zápis (conflict <B's createdTime, local>).md`, whose record points to B; `conflicts` lists the pair. Tegg renames, moves and trashes neither on Drive, and later runs make no second copy. A phone edit of the copy updates B;
  - with a record pointing to B, `Pages/Zápis.md` follows B and A becomes the copy;
  - `Poznámka.md` named once in NFC and once in NFD bytes: the same rule (names are compared in NFC);
  - `Plán.md` and `plán.md`: the same rule (names are compared case-folded, so the vault still opens on macOS);
  - two folders `Projekty` in one parent are read as one folder; a new phone file goes into the older one; Tegg merges, renames and trashes neither;
  - resolving the pair in `conflicts` by keeping `Pages/Zápis.md` moves the copy into `.trash/`; the next run moves B into Drive's `.trash/Pages/` (the same file ID, not `trashed: true`; D-2745).

  *(L4s)* Test: `fr_syn_20_ac5_two_files_with_one_name_on_drive`
- **AC-6** **An interrupted run finishes later (T1).** A run with 40 transfers (20 downloads, 15 uploads, 3 trashes, 2 conflict copies) is cut, in turn, at each of its N remote calls (the fake fails call k and every call after it) and at each of its local writes. A full run follows each cut.
  - The final vault and Drive equal those of an uncut run: the same paths with the same bytes, conflict copies included.
  - No Drive file is created twice: a create cut after Drive made the file is found by name before a second create (D11).
  - No file on either side is lost, truncated or replaced by an older version at any point.
  - After the next vault open, no `.tegg-tmp` file is left (FR-SYN-02 AC-4).

  *(L4s)* Test: `fr_syn_20_ac6_interrupted_run_finishes_later`
- **AC-7** **Rebuilding the sync state by comparing both sides (RA22 D16, D17; T1).** After a settled run, the test deletes the sync state's records (`state.json` and its journal; the pairing stays, D-2740); in a second case it truncates the state file, and in a third it gives it an unknown schema version. Then: Výlet differs between the sides, `Pages/Jen tady.md` is only on the phone, `Pages/Jen na Drive.md` only on Drive, Rozpočet výletu is the same on both, and `mapa.png` is not downloaded. The next run:
  - rebuilds the state, reading the phone's files to hash them;
  - transfers nothing for Rozpočet výletu and the other identical files;
  - copies Jen tady to Drive and Jen na Drive to the phone;
  - keeps both versions of Výlet as AC-2 does, the phone's in place;
  - deletes and trashes nothing on either side;
  - keeps `mapa.png` not downloaded, recreates its record from Drive, and never uploads anything for it.

  *(L4s)* Test: `fr_syn_20_ac7_rebuild_state_by_comparing`
- **AC-8** **Runs are incremental (T2).** On a Drive of 2,000 files, after a settled run:
  - one Drive edit: the next run's requests are one change-list page and one download; there is no folder listing and no metadata read of another file;
  - the phone's scan reads the contents of no unchanged file (stat only; it re-hashes only on a changed size or mtime, D-175);
  - an invalid or expired change token (the fixture's error) makes the run list the vault folder in full; the final state equals that of an incremental run, and a new token is stored;
  - a file moved out of the vault folder on Drive counts as deleted there (D8); a file moved in counts as new (D12).

  *(L4s; L1d for the token error)* Test: `fr_syn_20_ac8_runs_are_incremental`
- **AC-9** **Moves transfer no bytes (AP-2221; T2).** On Drive, `Pages/` is renamed to `Stránky/` (12 files, 3 MiB, `mapa.png` not downloaded among them):
  - the phone renames its files to `Stránky/…` with zero bytes downloaded, and the records follow;
  - the open Výlet follows by `id` (AND-3 FR-SYN-03 AC-43): its next save goes to `Stránky/Výlet.md`.

  A note moved to `.trash/` on the phone (`object_trash`) is a Drive move of the same file ID, with no upload of bytes. *(L4s)* Test: `fr_syn_20_ac9_moves_transfer_no_bytes`
- **AC-10** **A Drive change during an upload is kept (AP-2220; T1).** A hook changes Drive's `Výlet.md` after the run's check and before its update. After the update, the run finds a revision it didn't expect between the record's revision and its own, and saves that revision's bytes as `Pages/Výlet (conflict 2026-10-14 12-00).md`. The copy is uploaded and listed in `conflicts`. No version is lost. *(L4s)* Test: `fr_syn_20_ac10_drive_change_during_upload_is_kept`
- **AC-11** **What Tegg doesn't sync (RA20; AP-2210, AP-2211; T2).** Drive holds a Google Doc `Zápis z porady`, a Sheet, a shortcut `Zkratka` to a folder outside the vault, a file named `a/b.md`, a file with a 300-byte name, `.obsidian/workspace.json`, `.DS_Store` and `.Výlet.md.tegg-tmp`. The phone holds `.Rozpočet výletu.md.tegg-tmp`. After two runs:
  - none of them is downloaded, uploaded, changed, moved or trashed: their Drive IDs appear in no write request, and the phone's temp file stays as it is;
  - no request lists the shortcut's target;
  - Settings › Sync shows `5 items Tegg doesn't sync`, and its list names the Doc, the Sheet, `Zkratka`, `a/b.md` and the long name, each with its kind.

  *(L4s; L5p for the list)* Test: `fr_syn_20_ac11_what_tegg_does_not_sync`
- **AC-12** **Offline, busy, full, gone (AP-2222, AP-2230; T1).** With a fake clock:
  - **No network:** the run ends within 10 s with `Offline`. Nothing on the phone changes; saving goes on (FR-SYN-07 AC-4); the first trigger after the network is back uploads the pending files.
  - **Busy** (429, 403 `rateLimitExceeded` or 500 on one request): the request is retried after 1, 2, 4, 8 and 16 s. Success on the third try completes the run. After six failed tries (the first and five retries, D-2746) the run ends with `Google Drive is busy. Tegg will try again.`, and what it already transferred stays done.
  - **Full** (403 `storageQuotaExceeded` on an upload): uploads stop, downloads go on, and the status is `Google Drive is full`. No local file changes because of it.
  - **Folder gone** (404 for the vault's folder, or it is trashed): sync stops with `The vault's Drive folder can't be found`, and nothing on the phone is deleted. A folder renamed or moved within My Drive keeps syncing, by its ID.

  *(L4s; L1d for the error replies)* Test: `fr_syn_20_ac12_offline_busy_full_gone`
- **AC-13** **When sync runs, and when it doesn't (RA21; AP-2224).**
  - **L4s and L5p:** each trigger of RA21 starts a run as its row says; with the switch off only `Sync now` does; a trigger during a run queues exactly one more run; `hidden` with uploads pending starts a run that downloads nothing.
  - **APK (amended by D-2812):** the release and test APKs declare `FOREGROUND_SERVICE`, `FOREGROUND_SERVICE_DATA_SYNC` and `POST_NOTIFICATIONS`, and exactly one `service` of Tegg's own code: `app.tegg.android.SyncService`, `android:exported="false"`, `android:foregroundServiceType="dataSync"` (the test input method lives in its own APK, D-2519). They declare none of `RECEIVE_BOOT_COMPLETED`, another typed `FOREGROUND_SERVICE_*`, `SCHEDULE_EXACT_ALARM`, `USE_EXACT_ALARM`, `WAKE_LOCK`; no `receiver` for `BOOT_COMPLETED`; no `androidx.work` classes in the dex files.
  - **LA nightly:** after HOME and 10 minutes, `DirRemote`'s request log has no request after the upload-only run ended (D-2778).

  *(L4s; L5p; APK; LA nightly)* Test: `fr_syn_20_ac13_when_sync_runs`
- **AC-14** **Nothing is lost, both sides agree: a property (TS-L2; T1).** Random histories on both sides, up to 30 operations each: create, edit, trash, delete, move, a Drive save in each shape of AC-4, a second Drive file with the same name. Runs happen at random points, and some are cut at a random call (AC-6). Each push runs 200 cases with a fixed seed and one new seed; nightly runs 5,000. After a last uncut run:
  - every byte sequence that was the content of a path on either side when any run started still exists: in place, as a conflict copy, in `.trash/`, or in Drive's trash or revisions;
  - no file that was changed since its last sync was deleted on either side;
  - both sides hold the same synced paths with the same bytes (RA20's ignored and not-downloaded files aside);
  - one more run makes zero transfers.

  A failing case prints its seed and the shortest history that still fails. *(L2; L4s; in `ac_engine_prop.rs`, D-2756)* Test: `fr_syn_20_ac14_property_nothing_lost_both_sides_agree`
- **AC-15** **An expired or revoked token (AP-2223; T1).**
  - An access token that has expired (401) is refreshed once, and the request is repeated; the run completes.
  - A refresh answered with `invalid_grant` stops the run. The status is `Sign in to Google again` (status line and Settings), and no request is sent until the owner signs in. Editing and saving go on. Nothing is deleted on either side.
  - After signing in with the same account, the next run transfers only the pending changes, with no full download.

  *(L4s; L1d; L5p for the status)* Test: `fr_syn_20_ac15_expired_or_revoked_token`
- **AC-16** **A brake on mass deletes (D-2792; T1).** A run whose plan would trash more than 20 files on Drive and more than 10 % of the pairing's records sends no trash request. Its other steps (uploads, downloads, moves) still run. The status is `Deletions held` (RA24) with the count, in the status line and Settings, until the owner chooses:
  - `Move to Drive's trash`: the next run sends exactly those trashes, and no more brake for them;
  - `Download them again`: the next run downloads those files from Drive into their paths (the records stay), and trashes nothing.

  Holding survives a cold start. 20 trashes, or 21 that are 10 % or less of the records, run without the brake. *(L4s; L5p for the status and the buttons)* Test: `fr_syn_20_ac16_brake_on_mass_deletes`
- **AC-17** **A run keeps going in the background (D-2812).**
  - **LA:** on a vault paired with `DirRemote` holding 60 notes that the phone doesn't have, with `ctl.json`'s `delayMs: 250` (each transfer waits 250 ms), `Sync now` starts a run; after its 5th download, HOME. Within 60 s, with the app still in the background, the run ends: every note is in the vault with Drive's bytes, the sync state records all 60, and `DirRemote`'s request log holds every download. While the run is going, `dumpsys activity services app.tegg` lists `app.tegg.android.SyncService` as a foreground service and `dumpsys notification` shows one notification of the app on the channel `sync` whose title is `Syncing {count} files…`. Within 2 s after the run ends neither is there. Back in the foreground, the status line shows nothing (or the next run's own count).
  - **LA:** a run that ends with an error (`ctl.json` `fail: [{ op: "download", status: "offline", after: 3 }]`) also stops the service and removes the notification within 2 s.
  - **LA:** with `POST_NOTIFICATIONS` refused (`pm revoke`), the same run still ends in the background, and no notification is posted.
  - **LA:** the first `Sync` of a pairing asks for notifications once (the system dialog, Android 13+); a later pairing, a cold start or `Sync now` doesn't ask again, whatever the answer was.
  - **L4s:** the shell's service guard (§24.1) is started before a run's first transfer and stopped when it ends, for each outcome (`Done`, `Stopped`, an error, a panic in a hook); a run with no transfers starts no service.
  - AC-13's nightly part still holds: after HOME and 10 minutes, no request after the run ended and no service.

  *(LA; L4s)* Test: `fr_syn_20_ac17_run_keeps_going_in_the_background`
- **AC-18** **Up to 4 transfers at once (D-2813).** `MemRemote` with a hook that holds each download or upload until released:
  - a run with 40 downloads has at most 4 downloads in flight at any time and reaches 4; the same for 40 uploads (D2) and for 40 updates (D3);
  - stages stay in order: no upload starts before the last download and conflict copy of the run has ended, and no trash before the last upload and phone move;
  - with `transfers: 4` and `transfers: 1` the same histories end in the same vault bytes, the same records and the same multiset of requests;
  - a run cut at a random transfer with 4 in flight (AC-6's cut, 200 seeds) loses nothing: AC-14's invariants hold after one more uncut run;
  - the shell builds the engine with `transfers: 4` (L1).

  *(L4s; L1)* Test: `fr_syn_20_ac18_four_transfers_at_once`

### FR-SYN-21 One sync route per vault

- **AC-1** **Built-in sync only for vaults in Tegg's own storage (AP-2208).**
  - For a vault in shared storage, `settings/sync` shows only `Built-in sync works for vaults that Tegg keeps in its own storage. Set one up from Google Drive in the vault chooser.` `sync_pair` for a shared-storage vault is refused with `Unsupported`, and no request is sent.
  - A synced vault's folder is under the app's private files dir (`files/synced/<name>/`, AP-2208, D-2734).
  - A paired vault can't be paired again: `sync_pair` on it is refused.
  - The Mac is unchanged: none of RA26's IPC commands is registered on the desktop.

  *(L1; L5p; LA)* Test: `fr_syn_21_ac1_built_in_sync_only_in_tegg_storage`
- **AC-2** **Moving from the separate sync app (AP-2208; T1).** The `shell/` vault is open from shared storage. `Sync a vault from Google Drive` with `DirRemote` holding a copy of it creates a second vault in private storage.
  - The shared folder is untouched (listing, SHA-256, inodes, mtimes before and after) and stays in `Recent vaults`.
  - Both vaults open; the synced one's runs never read or write a path in shared storage.

  *(LA)* Test: `fr_syn_21_ac2_moving_from_the_sync_app`

### FR-VLT-01 Setting up a synced vault (adds to AC-1…AC-29)

- **AC-30** **From the chooser (AP-2208, AP-2209).** The chooser has `Sync a vault from Google Drive` (`sync.setup`), also on the permission screen.
  - It opens `sync/setup`: `Sign in to Google` (with the fake account, signed in at once), then `Choose the vault's folder on Google Drive`, listing My Drive's folders by name (D-122), each Tegg vault (a folder holding `.tegg/vault.yml`) marked `Tegg vault`.
  - A tap on a folder opens it. `Use this folder` is enabled only on a Tegg vault; on another folder it shows `This folder isn't a Tegg vault.` (D-2035).
  - Then `Vault name`, holding the Drive folder's name sanitised (D-52), with ` (2)` when a vault of that name is already in private storage. `Sync` shows `{count} files will be downloaded. Attachments download when a note that shows them opens.` and starts the first run.
  - While it runs, the page shows `Opening <name>…` with `Syncing {count} files…`. The vault opens when every Full file of RA20 is down.
  - Back before `Sync` creates nothing: no folder, no sync state.

  *(L5p; LA with `DirRemote`)* Test: `fr_vlt_01_ac30_set_up_a_synced_vault`
- **AC-31** **A first run never writes to Drive (RA22 D17; T1).** The first run of a pairing creates the private folder, downloads every Full file, records On demand files, and sends zero write requests to Drive.
  - A kill after half of the files: the next start shows `Opening <name>…` again and resumes without downloading the finished files again.
  - The half-made folder is never read as "deleted on the phone": Drive gets no trash and no upload until the first run has completed.
  - A path new on both sides with other bytes while the first run is unfinished (D14, D-2793): Drive's version is written on the phone as a conflict copy (`(conflict <stamp>)`, RA25) and recorded, so the first run completes; the phone's file is uploaded only after that.

  *(L4s; LA)* Test: `fr_vlt_01_ac31_first_run_never_writes_to_drive`
- **AC-32** **Synced vaults need no storage access (AP-2208).**
  - With access `deny` and a synced vault remembered, the start opens it with no permission screen. A remembered shared-storage vault still shows the screen (D-2016).
  - `Recent vaults` lists synced vaults with the mark `Google Drive`. Typing a private path into `Folder path` is still refused (D-2015).

  *(L5p; LA)* Test: `fr_vlt_01_ac32_synced_vaults_need_no_storage_access`
- **AC-33** **Computers in the chooser (D-2821, D-2824).** Google Drive holds a computer `My Mac` (a folder with no parent, outside My Drive) with the folders `Trezor` (a Tegg vault) and `Dokumenty`, and a second computer `My Laptop`.
  - `Choose the vault's folder on Google Drive` lists My Drive's folders as before, then a heading `Computers` with the rows `My Laptop` and `My Mac`, sorted by name (D-122), each with a computer icon and no `Tegg vault` mark.
  - A tap on `My Mac` shows its folders `Dokumenty` and `Trezor`, with `Trezor` marked `Tegg vault`; the path line reads `My Mac`. Back returns to the first page.
  - In `Trezor` the path line reads `My Mac/Trezor` and `Use this folder` is enabled; on `My Mac` itself it is disabled with `This folder isn't a Tegg vault.`
  - A folder page below My Drive, and a computer's page, show no `Computers` section.
  - With no computer on Drive, the first page has no `Computers` heading.
  - The Drive adapter lists computers with one `files.list` query `mimeType='application/vnd.google-apps.folder' and 'me' in owners and trashed=false` (every page), keeping folders without a parent; My Drive itself is never a computer.

  *(L5p; L1d)* Test: `fr_vlt_01_ac33_computers_in_the_chooser`
- **AC-34** **A vault under a computer syncs like one in My Drive (D-2824; T1).** `My Mac/Trezor` holds the sync fixture.
  - Pairing it runs the first run of AC-31: every Full file down, On demand files recorded, zero writes to Drive. Settings › Sync shows the folder `My Mac/Trezor`.
  - A note changed on Drive under `My Mac/Trezor` is downloaded by the next run; a note changed on the phone is uploaded into `My Mac/Trezor`, never into My Drive.
  - `My Mac/Trezor` renamed to `Trezor 2` on Drive keeps syncing, and Settings › Sync shows `My Mac/Trezor 2`. `Trezor` trashed on Drive shows `The vault's Drive folder can't be found` and changes nothing on the phone (FR-SYN-20 AC-12).

  *(L4s; L5p for the path line)* Test: `fr_vlt_01_ac34_vault_under_a_computer_syncs`
- **AC-35** **A synced vault in the vault switcher (D-2910).** With the synced vault `sync` and the shared-storage vault `Knihovna` in the recent vaults, the vault switcher's menu (`Vault: <name>. Switch vault`, and `Switch vault…` on `settings/vault`):
  - shows `sync` with the mark `Google Drive` and `Tegg's own storage` under its name; its private path (`/data/…/files/…`) is not shown;
  - shows `Knihovna` with its path and no mark.

  *(L5p)* Test: `fr_vlt_01_ac35_synced_vault_in_the_switcher`
- **AC-43** **Removing a synced vault that isn't open (D-3609, D-2728; T1).** With `Knihovna` open and the synced vault `sync` in the list, its × in the menu `Vaults` (and on the chooser) asks `Remove “sync” from this phone? The vault stays on Google Drive.`; nothing is removed before `Remove`, and `Cancel` changes nothing.
  - `Remove` sends one `sync_remove_vault` with its path and no `vault_recent_remove`; the row goes, `Knihovna` stays open, and no `Undo` shows, also none of an earlier removal.
  - With changes that aren't on Google Drive it is refused with `<n> changes aren't on Google Drive yet. Sync first.`, and when they can't be counted with `Tegg can't check this vault's changes. Nothing was removed.`; the row stays.
  - `Remove <n> vaults not found` never contains a synced vault, and `vault_recent_remove` refuses one.

  - A removal that is cut short (the app is ended, or a file can't be deleted) never leaves a vault with files missing that a later sync would trash on Google Drive: the vault is gone from the list and its sync state goes, and the next start removes the rest. This holds for the open vault too.

  *(L5p; L1 for the last two)* Test: `fr_vlt_01_ac43_remove_a_synced_vault_that_is_not_open`, `fr_vlt_01_ac43_…` in `app/src-tauri/src/recent.rs` and `syncremove.rs`, `bug_3609_fr_vlt_01_an_interrupted_removal_leaves_no_half_vault`
- **AC-44** **What the removal deletes (D-3609, D-2794, D-2796; T1).** `closed_vault_pending` counts, for a synced vault nobody has open, its changed, new and deleted files and its conflicts, as `Engine::pending` and `Engine::conflicts` do for the open one, and returns an error when the files can't be listed; counting changes no file, doesn't put the vault on the recent list or make it the last opened, and sends Drive nothing. A first run that hasn't finished counts the same way: what it brought down is on Drive, any other file isn't (D-3616). *(L4s)* Test: `fr_vlt_01_ac44_pending_of_a_closed_vault`, `bug_3616_fr_vlt_01_an_unfinished_download_counts_only_what_drive_lacks`
- **AC-45** **Removing a vault whose Drive folder is gone (D-3616; T1).** When the vault's folder on Google Drive is deleted, in the trash or not this account's, `Remove` doesn't remove yet, from the list or in Settings › Sync, and whether the vault is open or not. It asks `The folder of “sync” can't be found on Google Drive. This phone may hold the only copy of its notes, and removing the vault deletes it.` with `Remove anyway` and `Cancel`.
  - `Remove anyway` removes the phone's copy, also with changes that never reached Drive and when the first run never finished. `Cancel` changes nothing.
  - Whether the folder is there takes one request; without an answer (offline, signed out) it is what the last sync found. When Settings › Sync already shows that the folder can't be found, it asks this question at once.

  *(L4s, L5p)* Test: `bug_3616_fr_vlt_01_…` in `crates/tegg-sync/tests/bug_3616.rs` and `app/webkit/bug_3616_fr_vlt_01_a_vault_whose_drive_folder_is_gone_phone.test.ts`

### FR-VLT-03 Attachments on demand (adds to AC-1…AC-5)

- **AC-6** **Not downloaded is not deleted (RA22 D15; AP-2213; T1).** After pairing, `_attachments/mapa.png` is on Drive only.
  - No file or stub for it exists anywhere in the vault.
  - No run trashes it on Drive or uploads anything for it.
  - `![[mapa.png]]`, `[[mapa.png]]` and `Images/Mapa.md`'s `file:` resolve: they aren't broken links and aren't on the Broken links list. Deleting the index and reopening gives the same (the sync state lists the file).
  - A Drive change to it updates its record (size, checksum) and downloads nothing.

  *(L4s; L4)* Test: `fr_vlt_03_ac6_not_downloaded_is_not_deleted`
- **AC-7** **Opening a note fetches what it shows (AP-2212, AP-2213; T2).**
  - Opening Výlet starts the download of `mapa.png` within 1 s. The image shows when it is down (`naturalWidth > 0`), without reloading the note. The download is a temp file and a rename (FR-SYN-02 AC-18); afterwards it is an ordinary local file.
  - With `Download all attachments` on, every On demand file of 100 MB or less downloads while the app is open. Turning it off starts no new download and keeps what is down.
  - A 120 MB runtime attachment downloads only from a tap on `Download (120 MB)`.
  - Offline, the placeholder shows `Available when online` and no error.

  *(L5p; LA)* Test: `fr_vlt_03_ac7_opening_a_note_fetches_what_it_shows`

### FR-VLT-03 The online-only banner after 0.11.1 (D-2818…D-2820; adds to AC-1…AC-7)

On 0.11.1 a synced vault showed `117 files are online-only and not indexed. Make the folder available offline in your sync app.` for its attachments not downloaded yet. These criteria narrow the banner to notes and give the phone its own text. Contract: `docs/contracts/android-sync.md` §25.

- **AC-8** **The banner counts notes only (D-2818; Mac and phone).** A vault holds these placeholders:
  - `Pages/.Horská chata.md.icloud` and a dataless `Pages/Jen v cloudu.md`, which stand for notes;
  - `_attachments/.mapa.png.icloud` and a dataless `_attachments/foto.png`, which are attachments;
  - `.trash/Pages/.Stará.md.icloud` and `.obsidian/.poznámka.md.icloud`, which are under hidden folders.

  Then:
  - Opening it reports 2 for the banner (`VaultInfo.placeholders` is 2, and the banner names 2 notes).
  - None of the six is read, and neither note is in the index. AC-2's list of skipped files still holds all six.

  *(L4; L5 for the banner on the fake)* Test: `fr_vlt_03_ac8_banner_counts_notes_only`
- **AC-9** **Files only on Google Drive are not online-only (D-2819; T2).** A synced vault has `_attachments/mapa.png`, `_attachments/výlet.jpg` and `PDFs/plán.pdf`'s file only on Drive, and no stubs.
  - Opening it reports 0 for the banner, and the phone shows no `Offline files` region.
  - The three files are still never read by the indexer (AC-6), and their links resolve.
  - Settings › Sync shows `3 attachments not downloaded` (`sync.notDownloaded`).
  - After `mapa.png` is downloaded, the banner stays at 0.

  *(L4s; L5p)* Test: `fr_vlt_03_ac9_drive_only_files_are_not_online_only`
- **AC-10** **iCloud stubs on Google Drive (D-2820; T2).** The paired Drive folder holds `Pages/.Horská chata.md.icloud`, `Quick Notes/.Nápad.md.icloud`, `_attachments/.mapa.png.icloud` and `.trash/Pages/.Stará.md.icloud`.
  - A run downloads, uploads and trashes nothing for any of them, and no file for them exists on the phone.
  - The engine reports 2 stubs: `Pages/Horská chata.md` and `Quick Notes/Nápad.md`.
  - The phone's banner (the region `Offline files`) reads `2 notes are only iCloud placeholders, so their content isn't on this phone. Download them on the Mac that keeps them in iCloud.`, and Settings › Sync shows the same line. It doesn't show the Mac's text.
  - After `.Nápad.md.icloud` is replaced on Drive by `Nápad.md`, the next run downloads `Nápad.md`, reports 1 stub, and the banner names 1 note in the singular.
  - The counts survive a restart of the app without a run.
  - On a phone vault in shared storage with one local stub `Pages/.Horská chata.md.icloud`, the banner uses the same phone text naming 1 note.

  *(L4s; L5p)* Test: `fr_vlt_03_ac10_icloud_stubs_on_drive`

### FR-ATT-01 A not-downloaded image on the phone (adds to AC-1…AC-17)

- **AC-18** **A placeholder, never a broken image (AP-2213; T2).** While `mapa.png` isn't down (the fake holds the download), `![[mapa.png]]` in Výlet and the Image object page `Images/Mapa.md` show the `figure` `mapa.png, not downloaded` with `mapa.png · 41 KB · Not downloaded` and `Download` (`attachment.download:<n>`), at most the column's width. R77's broken-media placeholder never shows for it. `Download` starts it at once. Zero vault writes until the download's own rename. *(L5p)* Test: `fr_att_01_ac18_not_downloaded_image_on_the_phone`

### FR-SYN-02 Atomic sync writes (adds to AC-1…AC-17)

- **AC-18** **Downloads go through a temp file (T1).**
  - Every download writes `.<name>.tegg-tmp` in the target folder (FR-SYN-02 AC-2) and syncs it. Then it checks that the target still has the record's version (else D5 applies) and renames.
  - L0: `tegg-sync` writes the vault only through `VaultFs` (AR-04 AC-1's check covers the crate).
  - Temp files are never uploaded, and Drive's are never downloaded (RA20).

  *(L4s; L0)* Test: `fr_syn_02_ac18_downloads_go_through_a_temp_file`
- **AC-19** **Killed between download and rename (T1).** Simulated crashes (L4s) at each point:
  - after the temp file is written, before the rename;
  - after the rename, before the record is saved;
  - during an upload, before the record is saved;
  - after Drive created a new file, before the record is saved.

  After each, on the next start: the target holds the complete old or the complete new bytes; the temp file is removed once older than 1 minute (FR-SYN-02 AC-4) and never listed as a note; the next run sees equal bytes as in step, with zero transfers, no conflict copy and no second Drive file.

  **LA nightly:** 10 cycles of `kill -9` at a random moment 0–3 s into a run that downloads 200 files from `DirRemote`. After each, every vault file equals its Drive bytes or its previous bytes, and the final state equals Drive. *(L4s; LA nightly)* Test: `fr_syn_02_ac19_killed_between_download_and_rename`

### FR-SYN-03 / NFR-REL-02 Sync and the open note (adds to AC-1…AC-45)

- **AC-46** **A run never overwrites a save (T1).**
  - **Download:** a hook makes the editor's autosave of Výlet land between the engine's check and its rename. The engine's write is refused by the vault's base check, the save's bytes stay, and the run treats the path as D5.
  - **Upload:** an autosave lands after the engine read Výlet to upload it. The record holds the hash of the bytes uploaded, so the next run uploads the save.

  *(L4s with hooks)* Test: `fr_syn_03_ac46_a_run_never_overwrites_a_save`
- **AC-47** **The open note when both changed (AP-2219; T1).** Výlet is open.
  - No unsaved edit, Drive changed, phone unchanged: the note reloads in place (AND-3 FR-SYN-03 AC-40), with no banner.
  - An edit typed 100 ms before a run, and Drive changed: the run first flushes the edit (one `note_write`), then writes the conflict copy (D5). Within 2 s the banner `Changed outside Tegg` shows `This note changed on this phone and elsewhere. Both versions are kept until you choose.`, with `Your version` the note and the other version the copy.
    - `Keep mine` moves the copy to `.trash/` (`object_trash`), and the pair leaves `conflicts`.
    - `Keep theirs` writes the copy's text into Výlet (base: its version) and moves the copy to `.trash/`.
    - `Keep both` closes the banner, and the pair stays in `conflicts`.
    - `Compare` is AND-3's.
  - Drive deletes it while it is open with an unsaved edit: the flush makes it D9, so the run keeps the note, uploads it again, and is listed `Deleted elsewhere, changed on this phone · kept`. The local file is never deleted, and AND-3's deleted alert doesn't show.

  *(L5p; L4s)* Test: `fr_syn_03_ac47_open_note_when_both_changed`
- **AC-48** **The index follows a run within 2 s (AR-04 AC-3; T2).** Each path a run writes is reported to the core through the sync adapter. Within 2 s of each write, `index_search`, the type counts and backlinks show it, with the watcher turned off in the test. The engine's own writes are never taken as phone changes (FR-SYN-06 AC-60). *(L4s)* Test: `fr_syn_03_ac48_index_follows_a_run`

### FR-SYN-04 Conflicts from sync (adds to AC-1…AC-16)

- **AC-17** **Every pair the engine makes is listed (RA25; AP-2214, AP-2231; T2).** After runs that make D5 on Výlet (with `id`), D5 on Bez id (no `id`, 40 % equal lines), D5 on `.tegg/pinned.yml`, D5 on a downloaded `mapa.png`, D7, D9 and AC-5's duplicate:
  - `conflicts` lists each with RA25's kind and text, and the drawer's `Conflicts` count equals the list's;
  - the app bar says `7 notes need a choice`, and the list ends with `Nothing was overwritten. Open a note to compare the two versions and keep one, or both.`;
  - each row stays after a restart until a choice, whatever its `id` or similarity.

  On every platform, a file named `<stem> (conflict <YYYY-MM-DD HH-mm>).md` with ≥ 90 % equal lines and no shared `id` is listed as a possible copy of `<stem>.md` (FR-SYN-04 AC-2's hint list gains Tegg's own pattern, AP-2214; the Mac's core included). *(L4s; L5p; L4 for the pattern)* Test: `fr_syn_04_ac17_every_sync_pair_is_listed`
- **AC-18** **Resolving sync conflicts (T1).**
  - Both-changed pairs use AND-3's actions (FR-SYN-04 AC-14, AC-15). The dropped file goes to `.trash/` (AND-3's actions), and the next run moves it into Drive's `.trash/` (the same file ID, D-2745) and leaves the kept one in step.
  - D7 and D9 rows: `Keep` removes the row, and the file stays on both sides. `Move to trash` calls `object_trash` with the file's version as base; the next run moves it on Drive.
  - The Settings-file row: `Compare` shows both versions. `Keep this version` on the copy writes its bytes into `.tegg/pinned.yml` (base check) and moves the copy to `.trash/`; on the file, it moves the copy only. The stamp folder `.tegg/conflicts/<stamp>/` goes when it is empty (D-2744).
  - A file changed meanwhile refuses the action as editor FR-SYN-04 AC-11 says.

  *(L5p; L4s)* Test: `fr_syn_04_ac18_resolving_sync_conflicts`
- **AC-19** **A settings copy is never read as settings (AP-2215; T1).** A rebuilt state (AC-7) finds `.tegg/types/kniha.yml` and `.tegg/pinned.yml` different on the two sides.
  - Drive's versions are written to `.tegg/conflicts/2026-10-14 12-00/types/kniha.yml` and `.tegg/conflicts/2026-10-14 12-00/pinned.yml`.
  - The sidebar's Types list, the type count, the Queries list and the pins come from the files in place only: no type `kniha (conflict …)` and no second Kniha.
  - The Mac's core, opening the same vault, also ignores `.tegg/conflicts/` (L4 on the desktop options).

  *(L4s; L4)* Test: `fr_syn_04_ac19_settings_copy_never_read_as_settings`

### FR-SYN-06 Sync writes only what changed (adds to AC-1…AC-59)

- **AC-60** **Unchanged files are never uploaded or rewritten (T1).** After a settled run on the generated vault's notes:
  - **A run with no change:** zero transfers and zero vault writes; every vault file keeps its bytes, inode and mtime; no `VaultFs::read` of any file's contents (stat only); one change-list request.
  - **`touch` of 10 files** (mtime only): zero uploads; only those 10 are read, to hash them.
  - **Metadata-only changes on Drive** (`modifiedTime`, a description, `starred`, a new revision with the same `md5Checksum`) on 10 files: zero downloads.
  - **No echo:** files the run downloaded are never uploaded back after the watcher reports them, and files it uploaded are never downloaded back after the change list reports them.
  - **No rewriting:** every local write of the engine is Drive's bytes (a download or a conflict copy) or a delete. The engine never changes a note's text, frontmatter, links or `modified`, and starts no job (D-2007). (A rename the owner makes on the phone is the app's job, not the engine's, D-3601.)

  *(L4s)* Test: `fr_syn_06_ac60_unchanged_files_never_uploaded_or_rewritten`
- **AC-61** **A sync tour on the device (T1).** On the test APK with `DirRemote` and the `sync/` vault paired: open five notes, type in two, background and return, `Sync now`, turn the switches on and off, open Settings › Sync, cold start.
  - The vault files that changed are exactly the two edited notes and the files the test changed on "Drive"; `_attachments/mapa.png` may also appear, downloaded by `Download all attachments`, when its bytes equal Drive's (D-2777).
  - `DirRemote`'s log has exactly two updates and no other write request.
  - No file in shared storage was created or changed.

  *(LA)* Test: `fr_syn_06_ac61_sync_tour_on_the_device`

### FR-SYN-07 Offline on the phone (adds to FR-SYN-01 / FR-SYN-07 AC-1…AC-3)

- **AC-4** **Everything works offline (T1).** With `DirRemote` offline:
  - opening, editing, creating, `Move to trash` and resolving conflicts work as in AND-3, with no error dialog, and the status is `Offline`;
  - three offline sessions, each ended by a kill after its edits, then the network back: the next run uploads every edit;
  - Settings › Sync shows `{count} changes aren't on Google Drive yet` with the right count.

  *(L5p; L4s; LA)* Test: `fr_syn_07_ac4_everything_works_offline`

### FR-FMT-07 Bytes through sync (adds to AC-1…AC-41)

- **AC-42** **Byte-identical both ways (T1).** Every file of `tests/fixtures/format/roundtrip/`, plus runtime files with CRLF line ends, a BOM, no final newline, invalid UTF-8, NFD text, 0 bytes and 5 MiB:
  - uploaded from the phone, arrives on Drive with `md5Checksum` equal to the local file's MD5;
  - downloaded from Drive, lands with the same SHA-256.

  No line end, BOM or Unicode form of the content is changed, and the frontmatter is never touched. *(L4s; L1d for the upload body)* Test: `fr_fmt_07_ac42_bytes_identical_through_sync`

### FR-FMT-12 Names through sync (adds to AC-1…AC-19)

- **AC-20** **NFC names on the phone; Drive's names never changed (T2).**
  - Drive's `Pages/Poznámka.md`, named in NFD bytes, becomes the local NFC name. A phone edit updates that Drive file, and no request renames it.
  - A new phone file `Pages/Čtvrtletí.md` gets an NFC name on Drive.
  - Folder names follow the same rules. Both forms on Drive follow AC-5's rule.

  *(L4s)* Test: `fr_fmt_12_ac20_names_through_sync`

### FR-STO-07 The sync state is machine-local (adds to AC-1…AC-17)

- **AC-18** **Out of the vault and off Drive (T2).**
  - The sync state lives under the private files dir (`files/sync/<vault key>/`): the records, the change token, the pairing (account, Drive folder ID), the switches, the not-syncable list and the conflict rows.
  - None of it is in the vault folder or on Drive: the vault's listing equals Drive's synced listing, and `.tegg/` holds no sync file.
  - AND-1's backup exclusion (FR-STO-07 AC-14) covers it.
  - Deleting the records (`state.json` and its journal) gives FR-SYN-20 AC-7; the pairing, the switches and the conflict rows are separate files and stay. Deleting the whole folder unpairs the vault (D-2740).

  *(LA; L4s)* Test: `fr_sto_07_ac18_sync_state_is_machine_local`

### AR-04 The remote behind an interface (adds to AC-1…AC-4)

- **AC-5** **One engine, many remotes (AP-2207).**
  - `tegg-sync`'s engine works on a `Remote` trait; the Drive adapter, `MemRemote` and `DirRemote` implement it.
  - L0: outside the Drive adapter's module, `tegg-sync` names no Drive URL or field (`googleapis`, `md5Checksum`, `mimeType`, `pageToken`).
  - FR-SYN-20 AC-1…AC-4's scenarios give the same vault results against `MemRemote` and against the Drive adapter over `StubTransport`.
  - `tegg-sync` is a `SyncAdapter` named `drive` that reports the paths it writes (AR-04 AC-3), with no change to `tegg-index`, `tegg-jobs` or the editor.

  *(L0; L4s; L1d)* Test: `ar_04_ac5_one_engine_many_remotes`
- **AC-6** **The vault only through `VaultFs`.** AR-04 AC-1's L0 check covers `crates/tegg-sync`; the sync state is written through the machine-local store, never with `std::fs` in the crate. *(L0)* Test: `ar_04_ac6_sync_uses_vaultfs_only`

### AR-03 The sync core is platform-neutral (adds to AC-1…AC-15)

- **AC-16** **No platform and no network in `crates/` (AP-2205).**
  - `tegg-sync` depends on no `tauri*`, `android*`, `jni`, HTTP, TLS or socket crate (`cargo tree`).
  - It builds in the `android-check` step and on the Mac host, and its tests run headless (AR-03 AC-4).
  - The Android shell supplies the transport, the token store and the browser sign-in.

  *(L0; XC)* Test: `ar_03_ac16_sync_core_is_platform_neutral`

### NFR-SEC-01 Network only for sync (adds to AC-1…AC-5)

- **AC-6** **`INTERNET` in the release APK only (AP-2204).**
  - The release APK declares exactly `MANAGE_EXTERNAL_STORAGE`, `INTERNET`, the sync service's three (`FOREGROUND_SERVICE`, `FOREGROUND_SERVICE_DATA_SYNC`, `POST_NOTIFICATIONS`, D-2812) and permissions in its own namespace.
  - The test APK keeps AC-1's list (with the service's three), with no `INTERNET`.
  - Neither declares `ACCESS_NETWORK_STATE`, `ACCESS_WIFI_STATE`, `CHANGE_NETWORK_STATE`, `GET_ACCOUNTS` or any location permission.
  - `apk-check --expect release` and `--expect test` check these lists.

  *(APK)* Test: `nfr_sec_01_ac6_internet_only_in_the_release_apk`
- **AC-7** **Opt-in, and Google's API hosts only (AP-2204, AP-2205; T2).**
  - **L1:** the transport refuses, before any socket, every URL that isn't `https://www.googleapis.com/…` or `https://oauth2.googleapis.com/…`: `http:`, another host, an IP address, a port, `https://www.googleapis.com@evil.example/`, and a redirect to another host.
  - **L4 / L5p:** on a fresh install, opening and editing vaults and visiting `settings/sync` without signing in sends zero requests; after `Sign out of Google`, zero requests.
  - **L0:** in the Android build, only the shell's transport makes HTTP requests (`cargo tree`: `reqwest` only as Tauri's and the transport's, D-2046 amended); the WebView never loads a Google page (sign-in is in the browser).
  - **LA:** AC-3's monitor sees no socket of the app's uid for the whole run.

  *(L1; L4; L5p; L0; LA)* Test: `nfr_sec_01_ac7_opt_in_and_google_hosts_only`
- **AC-8** **The token stays in its store (AP-2203; T2).**
  - After a sign-in with the fixture's tokens, no IPC answer or event to the page, no `ui-state.json`, perf log, logcat line (LA: `logcat -d`), vault file or sync-state file contains `ya29.TEST-ACCESS` or `1//TEST-REFRESH`.
  - The token store's file doesn't contain them either (it is encrypted with a Keystore key).
  - `Sign out of Google` sends one revoke request (L1d), deletes the store's file and the Keystore key, and keeps the vault and the sync state.

  *(L1; L1d; LA)* Test: `nfr_sec_01_ac8_token_stays_in_its_store`

### AR-08 Releasing an APK that syncs (adds to AC-1…AC-7)

- **AC-8** **The OAuth client ID comes from outside the repository (AP-2201).**
  - `app:release` reads `~/.config/tegg/google-oauth.properties` (`clientId`, mode 600), or the file named by `TEGG_GOOGLE_OAUTH`. Without it, or with the file inside the repository, the release stops before building with one line naming the file (as AC-3).
  - The release APK holds the client ID; the test APK holds none.
  - L0: no tracked file contains `.apps.googleusercontent.com` or `GOCSPX-`.

  *(L1; APK; L0)* Test: `ar_08_ac8_oauth_client_id_from_outside_the_repo`
- **AC-9** **The fake remote stays out of the release (AP-2206).** The release APK's `libtegg_app_lib.so` doesn't contain the bytes `TEGG_TEST_REMOTE`; the test APK's does. A `test-env.json` with `TEGG_TEST_REMOTE` on a release build changes nothing (as AC-5). *(APK; LA)* Test: `ar_08_ac9_fake_remote_only_in_the_test_apk`

### FR-SET-01 Settings › Sync (adds to AC-1…AC-14)

- **AC-15** **The page (RA23, RA24; board Y1; AP-2226).** On a vault paired with `DirRemote`, `settings` lists `Sync` after `Vault`, and `settings/sync` shows RA23's parts in order:
  - the card `Up to date`, `Last synced at 11:58 · 26 files` (the `sync/` vault's Full files, D-2765), `Sync now`;
  - `Google Drive` `test@example.invalid`; `Drive folder` `My Drive/Tegg/sync`;
  - both switches; the text; `Sign out of Google`; `Remove from this phone`.

  Then:
  - with one file changed on "Drive", `Sync now` shows `Syncing 1 file…` (the `one` form), then `Up to date`;
  - each status of RA24, forced by the fake, shows its title;
  - a Drive rename of the folder to `Osobní` shows `My Drive/Tegg/Osobní` after the next run;
  - the switches survive a cold start;
  - nothing on the page writes the vault. AND-2's FR-SET-01 AC-14 "Not listed: … Sync" changes accordingly.

  *(L5p; LA once)* Test: `fr_set_01_ac15_settings_sync`
- **AC-16** **Sign out, and remove from this phone (AP-2223, AP-2228; T1).**
  - `Sign out of Google` asks `Sign out of Google? This phone keeps the vault. Sync stops until you sign in again.`; confirmed, the status is `Signed out` and no request follows. Signing in again with the same account resumes with only the pending changes.
  - `Remove from this phone` with pending uploads or open conflicts is refused with `3 changes aren't on Google Drive yet. Sync first.` (the count is the pending changes plus the open conflict rows, D-2754, plus the recovery copies of unsaved edits, D-2794) and removes nothing.
  - With none, it asks `Remove “sync” from this phone? The vault stays on Google Drive.`; confirmed, it deletes the private vault folder, its index and its sync state, sends no request, and shows the chooser.

  - If the pending count can't be read (the local listing fails), `Remove` is refused with `Tegg can't check this vault's changes. Nothing was removed.` (D-2796).
  *(L5p; L4s; LA once)* Test: `fr_set_01_ac16_sign_out_and_remove`

### FR-UX-07 The sync status line (adds to AC-1…AC-18)

- **AC-19** **Below the app bar only for states that need the owner (RA24; board Y3; AP-2225, D-3593).** *(changed by D-3592, D-3593: moving files show in the note's title line, AC-20)*
  - `Sign in to Google again`, `The vault's Drive folder can't be found`, `Google Drive is full` and held deletions (FR-SYN-20 AC-16) show as the `status` `Sync progress` directly below the app bar, under the indexing line when both show, and stay until resolved. A tap opens `settings/sync`.
  - No line shows while a run transfers files, nor for `Up to date`, `Offline`, `Retrying` or `Automatic sync is off`: on a list page, `main` keeps its place and height through a run. There is no sync icon in the app bar.
  - The line isn't modal: the drawer, rows and the editor work, and typing during a run keeps NFR-PERF-06 AC-8's bounds.

  *(L5p; LA once)* Test: `fr_ux_07_ac19_sync_status_line`
- **AC-20** **`Syncing` beside `Save state` (D-3592).** On the Note tab of a note with tabs, while a run transfers files (`syncing` with files left):
  - the `status` `Sync progress`, a small icon and the text `Syncing`, stands in the title line beside `Save state`, vertically centred on it; `Save state` keeps showing its own state (`Saved` with its checkmark). The other tabs, whose line holds the title, don't show it;
  - with the `Review` button in the line, it stands right after `Save state`; without it, where `Save state` ends the line, right before it;
  - when it comes and when it goes, the title, the tags row, the first block of the body, `Save state` and the `Review` button keep their places (± 0.5 px), with the caret in the body and the keyboard shown too (on a line with room for it; a full line is the 360 px case below);
  - it goes within 1 s of the run's end, and doesn't show for any other status;
  - a tap on it opens `settings/sync`; its hit area is at least 48 × 48 px;
  - at 360 × 800 with a long type name and the `Review` button, nothing in the line overlaps or leaves the screen: the type chip gets narrower, `Save state` moves with its end, and everything else keeps its place;
  - the icon turns; with `prefers-reduced-motion: reduce` it stands still.

  *(L5p; LA once with AC-19)* Test: `fr_ux_07_ac20_syncing_beside_save_state`

### FR-UX-03 Sync controls are commands (adds to AC-1…AC-62)

- **AC-63** **FR-UX-03 AC-58's rule on AND-4's surfaces (D-2405).** Every control of `settings/sync`, `settings/sync/skipped`, `sync/setup`, the status line, a note's `Syncing`, the attachment placeholder and the new Conflicts actions carries a registered `data-command` from RA26. Running each by id (`__TEGG_TEST__.run`) has the tap's effect. Rows of the Drive folder list are object-list rows and stay exempt. *(L5p; L1)* Test: `fr_ux_03_ac63_sync_controls_are_commands`

### FR-UX-08 TalkBack and sync (adds to AC-1…AC-31)

- **AC-32** **Named and stated.**
  - At L5p: the status line and a note's `Syncing` (AC-20 of FR-UX-07) are a polite `status` with their text; the switches are `switch`es with RA27's names and `aria-checked`; the placeholder is the `figure` `<name>, not downloaded`; the setup steps' headings are level 1.
  - On the device, `uiautomator dump` lists `Sync now` and both switches as checkable nodes with their names and states.

  *(L5p; LA)* Test: `fr_ux_08_ac32_talkback_and_sync`

### FR-UX-05 Themes on the sync surfaces (adds to AC-1…AC-31)

- **AC-32** **Contrast.** The axe `color-contrast` rule reports zero violations, and FR-UX-05 AC-5 holds, at 412 × 915 in light and dark on: `settings/sync` in each RA24 status, `settings/sync/skipped`, each step of `sync/setup`, the status line, the attachment placeholder, and `conflicts` with every RA25 kind. *(L5p)* Test: `fr_ux_05_ac32_contrast_on_sync_surfaces`

### NFR-OTH-02 Strings of AND-4 (adds to AC-1…AC-29)

- **AC-30** **Catalog, pseudo-locale, plurals.**
  - Every string of RA27 is a catalog key, with no literal in the phone components (AC-1's L0 rule).
  - With the pseudo-locale, every visible text of AND-4's surfaces is inside `⟦ ⟧`, except user content (names, paths, the email).
  - With the Czech test catalog, `Syncing {count} files…`, `{count} files`, `{count} attachments not downloaded`, `{count} items Tegg doesn't sync`, `{count} changes aren't on Google Drive yet` and `{count} notes need a choice` pick three forms for 1, 3 and 5.
  - Times follow the Date & time setting.

  *(L0; L1; L5p)* Test: `nfr_oth_02_ac30_strings_of_and4`

### NFR-PERF-08 Sync on the emulator, report-only (adds to AC-1, AC-2)

- **AC-3** **Bounds a defect, not a target (D-2010; AP-2227).** On the emulator with `DirRemote` (no network) and the generated vault (`--small-images`, attachments on demand), the perf log reports, and the run fails only above these bounds:
  - `sync-run` with no change: p95 ≤ 2,000 ms over 10 runs;
  - a note saved to its upload done (`sync-uploaded`): p95 ≤ 7,000 ms over 10 saves (5 s of it is RA21's wait);
  - the first pairing until the vault opens: ≤ 600 s;
  - CPU in 60 s idle in the foreground, between two runs: ≤ 3 s.

  *(LA nightly)* Test: `nightly_nfr_perf_08_ac3_sync_on_the_emulator`

### FR-UX-01 The sync screens' design (adds to AC-1…AC-10)

- **AC-11** [manual] **Design review on the owner's phone.** The owner compares Settings › Sync, the status line, the setup flow and `conflicts` with board `Mobile`'s Y1…Y3, in light and dark, with gesture and three-button navigation. Each deviation is recorded in `qa/manual/and-4.md` as an issue or as accepted. *(manual)*

---

## Renaming a note on the phone (D-3601, 2026-12-27)

In a vault with built-in sync the phone renames notes as the Mac does. The rename engine is rename.md's (FR-FMT-08 AC-5…AC-10, FR-LNK-03 AC-7…AC-18); these criteria say where the phone offers it and what sync does with it. **Renamable vault** below: `sync_state` answers `route: builtIn` and `canRename: true`. Contract: `docs/contracts/android-sync.md` §27.

### FR-EDT-01 The title on the phone (adds to android-edit.md AC-18)

- **AC-21** **The title is a field in a renamable vault (D-3601).** On Výlet in a renamable vault:
  - the Note tab's `h1` holds the `textbox` `Title` with the note's title and no description; there is exactly one `h1` in the accessibility tree; the field looks like the fixed title (same font size, weight and place, ± 1 px) and wraps;
  - the other tabs show the title as the fixed `h1` text, without `Rename this note on the Mac.`; after a rename they show the new title;
  - the title is fixed as in AC-18, with its description, when `route` is `shared`, when `canRename` is false, and before `sync_state` has answered; it is fixed without a field on a read-only note, a daily note, a note in `.trash/`, in the source view, and while the merge banner or the deleted alert shows.

  *(L5p)* Test: `fr_edt_01_ac21_title_field_in_a_renamable_vault`

### FR-FMT-08 Renaming on the phone (adds to android-edit.md AC-11)

- **AC-12** **Commit renames, typing doesn't (D-3601, D-268; T1).** On Výlet in a renamable vault:
  - typing in `Title` sends no `note_rename` and leaves the path as it is;
  - Enter (`insertParagraph`, RA16), a tap in the body, a tap on another tab or a bottom-bar button, and system Back each send exactly one `note_rename` with the path, the new title and the title before the edit; afterwards the file is at the new name with `title:` set, the old path is gone, and a page that still shows the note has the route `note/<new path>`; Enter puts the caret at the start of the body;
  - an unchanged title sends nothing; an emptied title comes back and sends nothing;
  - text typed in the body right after the commit is saved at the new path, and no write names the old path after the rename;
  - with such text not saved yet, leaving the note waits until the rename has ended and the text is saved; with nothing but the title unsaved it doesn't wait. An app sent to the background keeps the text as a recovery copy, which follows the note to its new path (android-edit.md FR-EDT-08 AC-17);
  - when the file on disk has an edit the page hasn't shown yet, the commit shows the merge banner and renames nothing (NFR-REL-02).

  *(L5p; LA on a synced vault)* Test: `fr_fmt_08_ac12_commit_renames_on_the_phone`

### FR-LNK-03 Links follow a rename on the phone (adds to rename.md AC-7…AC-20)

- **AC-27** **Only a renamable vault's core renames (D-3601, D-2007; T1).** With the Android shell's core options (`bulk_jobs: false`):
  - without `allow_note_rename`, a note rename is refused with `Unsupported`, and nothing is written;
  - with it, a note rename moves the file and rewrites every link to it as rename.md AC-7 and AC-13; `Undo` restores every file's bytes, `Redo` applies it again, and an interrupted rename, or an interrupted `Undo` or `Redo` of one, can be finished or undone; a vault closed while a rename still has notes to update leaves an interrupted rename;
  - every other job is still refused with `Unsupported` and writes nothing, and no tidy job starts.

  *(L4)* Test: `fr_lnk_03_ac27_only_note_renames_on_the_phone`
- **AC-28** **The phone shows what a rename did (FR-UX-07 AC-9).** On the phone in a renamable vault:
  - a rename that rewrites other notes shows the `status` `Updating links in {n} notes`, then `Updated links in {n} notes` with `Undo` for 5 s, inside the screen, above the bottom bar, not over the title; `Undo` is at least 44 px high and restores the old name and links; a rename that rewrites no other note shows nothing;
  - links that could not be updated show `{n} notes not updated`, which opens the list with `Open`, `Retry` and `Retry all`; the list fits the screen at 360 × 800, Back closes it;
  - a rename that a crash interrupted shows `Renaming "{old}" was interrupted: {done} of {total} links updated` with `Finish` and `Undo` when the vault opens, but not before `canRename` is true; a choice that is refused keeps it.

  *(L5p)* Test: `fr_lnk_03_ac28_the_phone_shows_what_a_rename_did`
- **AC-29** **A rename reaches Drive without loss (D-3601; T1).** With `DirRemote`, a vault in step, and a rename on the phone of a note that two others link to:
  - after the next run Drive holds the note at its new name and both rewritten notes with the phone's bytes, and the old name is in Drive's trash; there is no conflict copy, and a second run transfers nothing;
  - when Drive has another edit of a linking note before that run, the phone's version and Drive's are both kept, one as a conflict copy (RA25);
  - when Drive has another edit of the renamed note itself, the renamed file keeps the phone's bytes and Drive's edit is kept too, at the old name.

  *(L4s)* Test: `fr_lnk_03_ac29_a_rename_reaches_drive_without_loss`

## Owner checks (manual)

These need the owner's phone, Mac, Google account and Cloud project. They are recorded in `qa/manual/and-4.md` and are not criteria (except FR-UX-01 AC-11). OC-4 (AND-1) comes first (AP-2200); the others run on the first APK release that holds AND-4. All use a test Drive folder with a copy of a generated vault, never the real vault (D-62).
- **OC-11** [manual] **Sign-in on the owner's phone.** Sign in with the release APK. Record the consent screens shown, and whether sync still works 8 days later without signing in again (a project in testing mode issues refresh tokens that end after 7 days; AP-2202).
- **OC-12** [manual] **Phone and Mac, both ways.** With the Mac on the Drive desktop client and Tegg on the Mac: an edit on each side arrives on the other; a note edited on both before a sync gives a conflict copy on the phone, listed in Conflicts on the phone and on the Mac; a delete on the Mac and an edit on the phone give the `Deleted elsewhere` row; a title rename on the Mac arrives as a move; an image opened on the phone downloads. Record anything Drive or the Mac client did that FR-SYN-20 AC-4 and AC-5 don't cover.
- **OC-13** [manual] **Offline and revoked.** Airplane mode during edits, then back online. Remove Tegg's access at the Google account's security page: the phone shows `Sign in to Google again` and loses nothing.
- **OC-14** [manual] **Leaving the separate sync app.** Set up the vault from Drive (FR-SYN-21 AC-2), check it against the Mac, then remove the old shared folder and the sync app by hand.

---

## Real-app tests (D-382)

- `crates/tegg-sync/tests/`: `ac_engine.rs` (FR-SYN-20 AC-1…AC-16, FR-SYN-02 AC-18, AC-19, FR-SYN-03 AC-46, AC-48, FR-SYN-04 AC-17…AC-19, FR-SYN-06 AC-60, FR-SYN-07 AC-4, FR-FMT-07 AC-42, FR-FMT-12 AC-20, FR-VLT-01 AC-31, FR-VLT-03 AC-6, AR-04 AC-5), `ac_drive.rs` (the L1d parts), `ac_engine_prop.rs` (FR-SYN-20 AC-14; D-2756).
- `app/e2e-android/android_sync.ac.test.ts`: FR-SYN-21 AC-1, AC-2; FR-VLT-01 AC-30…AC-32; FR-VLT-03 AC-7; FR-SYN-06 AC-61; FR-SYN-07 AC-4; FR-STO-07 AC-18; FR-SET-01 AC-15, AC-16; FR-UX-07 AC-19; FR-UX-08 AC-32; FR-SYN-20 AC-13, AC-17; NFR-SEC-01 AC-7, AC-8; AR-08 AC-9.
- `app/e2e-android/nightly_android_sync.ac.test.ts`: FR-SYN-02 AC-19 (device part); NFR-PERF-08 AC-3.
- The L5p tests are `app/webkit/phone_sync_*.ac.test.ts`, on WebKit and Chromium (D-2009). The APK checks are in `tools/qa/test/apk_check.ac.test.ts`; AR-08 AC-8's L1 part is in `app/test/release_plan.ac.test.ts`.

---

## Trace: requirement → criteria

| Requirement / rule | Criteria | Decisions (points) |
| --- | --- | --- |
| FR-SYN-20 | AC-1…AC-18 (18) | D-2001, D-2005, plan §3.4, §5; D-2700, D-2705, D-2706, D-2710, D-2711, D-2714, D-2716…D-2724, D-2730 (AP-2200, AP-2205, AP-2206, AP-2210, AP-2211, AP-2214, AP-2216…AP-2224, AP-2230) |
| FR-SYN-21 | AC-1, AC-2 (2) | D-2003, D-2004; D-2708 (AP-2208) |
| FR-VLT-01 | AC-30…AC-35, AC-43…AC-45 (9) | D-2015, D-2016, D-2035; D-2708, D-2709 (AP-2208, AP-2209); D-2821, D-2824; D-2910; D-3609; D-3616 |
| FR-VLT-03, FR-ATT-01 | AC-6, AC-7; AC-18 (3) | plan §3.4; D-2711…D-2713 (AP-2211…AP-2213) |
| FR-VLT-03 | AC-8…AC-10 (3) | D-2818…D-2820 (0.11.1 feedback) |
| FR-SYN-02 | AC-18, AC-19 (2) | plan §5 |
| FR-SYN-03 / NFR-REL-02 | AC-46…AC-48 (3) | D-2510; D-2707, D-2717, D-2719 (AP-2207, AP-2217, AP-2219) |
| FR-SYN-04 | AC-17…AC-19 (3) | D-176, D-177, D-757, D-2524; D-2714…D-2716, D-2731 (AP-2214…AP-2216, AP-2231) |
| FR-SYN-06, FR-SYN-07 | AC-60, AC-61; AC-4 (3) | D-2007; D-2722 (AP-2222) |
| FR-FMT-07, FR-FMT-12 | AC-42; AC-20 (2) | AR-06; D-2718 (AP-2218) |
| FR-STO-07 | AC-18 (1) | D-2030 |
| AR-04, AR-03 | AC-5, AC-6; AC-16 (3) | plan §3.4, §8; D-2705, D-2707 (AP-2205, AP-2207) |
| NFR-SEC-01 | AC-6…AC-8 (3) | D-2002, D-2005, D-2046; D-2700, D-2702…D-2705, D-2723, D-2729 (AP-2200, AP-2202…AP-2205, AP-2223, AP-2229) |
| AR-08 | AC-8, AC-9 (2) | D-2021, D-2032; D-2701, D-2706 (AP-2201, AP-2206) |
| FR-SET-01 | AC-15, AC-16 (2) | D-2411; D-2723, D-2726, D-2728, D-2730 (AP-2223, AP-2226, AP-2228, AP-2230) |
| FR-UX-07 | AC-19, AC-20 (2) | D-2725 (AP-2225), D-3592, D-3593 |
| FR-EDT-01, FR-FMT-08, FR-LNK-03 | AC-21; AC-12; AC-27…AC-29 (5) | D-3601 (renaming a note on the phone) |
| FR-UX-03, FR-UX-08, FR-UX-05, NFR-OTH-02 | AC-63; AC-32; AC-32; AC-30 (4) | D-2405 |
| NFR-PERF-08 | AC-3 (1) | D-2010; D-2727 (AP-2227) |
| FR-UX-01 | AC-11 [manual] (1) | D-2008 |
| RA20…RA25 | (reference tables) | D-2711 (RA20), D-2724, D-2732 (RA21), D-2716…D-2718 (RA22), D-2726 (RA23), D-2725, D-2726 (RA24), D-2731 (RA25) |

**54 new criteria, 53 automated, 1 [manual]; five more with D-3601.** Four owner checks (manual) are not criteria.

**Changes that follow the approval:**
- **README:** done; this file's row in `docs/acceptance/README.md`.
- **BRD:** done in v1.350: D-2700…D-2732; FR-SYN-20 and FR-SYN-21 gain Android notes, NFR-SEC-01 names the hosts and the transport; D-2002 and D-2034 are amended by D-2704, D-2005 by D-2702 and D-2703, D-2015 and D-2016 by D-2708, D-2046 by D-2705.
- **data-safety.md (still to do):** FR-SYN-01 AC-1 ("no network calls") gains "except the Android shell's sync transport (D-2002)"; its check stays green if no network code enters `crates/` (D-2705). FR-SYN-04 AC-2's hint list gains `(conflict <stamp>)` (D-2714).
- **android-shell.md (`AC-Test-Change`, still to do):** NFR-SEC-01 AC-1 (the release APK gains `INTERNET`), AC-2 (the transport), AR-03 AC-9's lists (RA26's commands), RA1 and RA3 (synced vaults skip the permission screen), RA4 (the chooser's new entry).
- **android-phone.md (`AC-Test-Change`, still to do):** FR-SET-01 AC-14 (`Sync` is listed), RA9 (new routes), RA10 (`Conflicts` counts sync rows).
- **android-edit.md:** none of its criteria changes; FR-SYN-04 AC-16 and OC-9 keep the separate app's case for shared-storage vaults.
- **test-strategy (still to do):** layers L4s and L1d; `qa.config.json` gains `tegg-sync`'s tests (push) and its property test (nightly).
- **Contract:** done, `docs/contracts/android-sync.md`, accepted 2026-12-06 (CP-1…CP-24 → D-2733…D-2756, BRD v1.351), written after OC-4 steps A…G.
- **AC fixes after the contract (D-2733…D-2756),** applied in this file (no tests existed yet, so no `AC-Test-Change`): (1) RA22 D8, D9, FR-SYN-20 AC-3, FR-SYN-03 AC-47: no 2-minute wait (D-2735). (2) FR-SYN-20 AC-4: shapes (a), (b), (d) and the title rename (e); (c) dropped (D-2739). (3) RA22's move sentence: Drive moves by file ID (D-2737). (4) FR-SYN-20 AC-5 and FR-SYN-04 AC-18: a resolved pair's dropped file is a Drive move into `.trash/`, not `trashed: true` (D-2745). (5) FR-SYN-04 AC-18: only the kept settings copy moves, the empty stamp folder goes (D-2744). (6) FR-SYN-20 AC-12: six tries (D-2746). (7) FR-SYN-21 AC-1: `files/synced/<name>/` (D-2734). (8) FR-SYN-20 AC-7, FR-STO-07 AC-18: the records are the state; the pairing stays (D-2740). (9) FR-SET-01 AC-16: the refusal's count (D-2754). (10) RA26: `sync_signal`, `sync_preview`, `sync_conflict_keep`'s `version` (D-2747). (11) FR-SYN-20 AC-14's file `ac_engine_prop.rs` (D-2756). (12) Prerequisites: OC-4 ran (steps A…G).

---

## Points for the owner (AP-2200…AP-2232 → D-2700…D-2732, accepted as proposed)

Raised while writing these criteria; the owner approved every proposal on 2026-12-04 ("Approve all"), recorded as D-2700…D-2732 in BRD v1.350 (AP-22nn → D-27nn). Each criterion that depends on one names it and follows its **proposal**. AP-2200 is a prerequisite; AP-2201…AP-2207 are about sign-in, security and testing; AP-2208…AP-2209 about where a synced vault lives; AP-2210…AP-2221 about what the engine does; AP-2222…AP-2232 about errors, timing and the screens.

| AP | Point | Proposal | Alternative | Affects |
| --- | --- | --- | --- | --- |
| AP-2200 | **OC-4 never ran (prerequisite).** Nothing about the Drive API here was checked. | Run OC-4 before the contract's Drive section and the red tests, on a test Drive folder with a copy of a generated vault. Record: (1) which OAuth client type and redirect work on Android (AP-2202); (2) the consent screen's publishing status and how long refresh tokens last (a project in testing mode ends them after 7 days); (3) the access token's lifetime; (4) the change list for the vault folder, including how trashed and moved files appear; (5) how the Mac client uploads Tegg's atomic write: an update, a delete and a create, or a temp file renamed (FR-SYN-20 AC-4's shapes); (6) whether the Mac client uploads `.tegg-tmp` files; (7) how the Mac client shows two Drive files with one name; (8) whether `revisions.list` works for `.md` files (AP-2220); (9) whether every uploaded `.md` has `md5Checksum`. If (1) finds no working route, AND-4 stops after the ACs and the options go to the owner. | Write the contract and the engine's red tests (fake remote only) meanwhile; only the Drive adapter's tests wait | FR-SYN-20 AC-4, AC-5, AC-10, AC-15, NFR-SEC-01 AC-8, OC-11 |
| AP-2201 | **Where the OAuth client ID lives.** The build needs it; the repository must never hold a secret or the owner's project identity. | `~/.config/tegg/google-oauth.properties` (`clientId=…`, mode 600; or `TEGG_GOOGLE_OAUTH=<file>`), read by `app:release` and compiled into the release APK only, like the signing config (D-2021). An Android client type has no client secret, so none exists anywhere. Without the file the release stops with one line naming it. An L0 check refuses `.apps.googleusercontent.com` and `GOCSPX-` in tracked files. | Build without it, with Sync shown as "not set up in this build" | AR-08 AC-8 |
| AP-2202 | **How sign-in works on Android.** D-2005 says "sign-in in the system browser". Google may refuse custom-scheme redirects for Android OAuth clients and point apps to Play services' Authorization API instead (not checked; OC-4 item 1). | A Custom Tab (the system browser) with PKCE and a redirect back to the app through the Android client registered for `app.tegg.preview` and the release key's certificate. If OC-4 shows Google refuses it, Play services' Authorization API, which also keeps Tegg out of the password page. Tegg never shows a Google page in its WebView. | A "Desktop" client type with a loopback redirect (Tegg would listen on a local port) | NFR-SEC-01 AC-7, OC-11 |
| AP-2203 | **"The token in the Android Keystore".** The Keystore holds keys, not tokens. | The refresh token is encrypted with an AES key kept in the Android Keystore (non-exportable) and stored in the private files dir. The access token lives in memory only. Neither ever reaches the page, the vault, `ui-state.json`, logs or backups. Sign-out deletes the file and the key. | `EncryptedSharedPreferences` (same effect, an AndroidX dependency) | NFR-SEC-01 AC-8 |
| AP-2204 | **The `INTERNET` permission.** It is granted at install and can't be added when sync is switched on. D-2002 wants sync opt-in. | The release APK always declares `INTERNET` and no other network permission. Opt-in is enforced in code: no request before sign-in, checked at L4/L5p. The test APK keeps no `INTERNET`, so the LA suite never touches the network and NFR-SEC-01 AC-3's monitor keeps holding. `apk-check` gets separate lists for `--expect release` and `--expect test`. | A second "sync" APK flavour, so a phone without sync never has `INTERNET` | NFR-SEC-01 AC-6, AC-7 |
| AP-2205 | **Where network code lives, and the HTTP client.** D-2046 lets no other HTTP client into the Android build. FR-SYN-01 AC-1 says the app makes no network calls. | No network code in `crates/`. `tegg-sync` defines a `Transport` trait (requests and responses as data). The Android shell implements it with Tauri's own `reqwest` (D-2046 amended), refusing any host but `www.googleapis.com` and `oauth2.googleapis.com` over HTTPS. The desktop has no transport. | The Kotlin plugin makes the requests (`HttpsURLConnection`), with Rust handing it request data | AR-03 AC-16, NFR-SEC-01 AC-7, FR-SYN-01 AC-1 |
| AP-2206 | **How tests replace Drive.** No test may touch the network or a real account (D-60, D-62). | `MemRemote` (in-memory, with Drive's semantics and fault injection) for L4s. The Drive adapter against `StubTransport` with synthetic JSON for L1d. On the emulator, `TEGG_TEST_REMOTE=<private dir>` in `test-env.json` selects `DirRemote` (a folder-backed fake with a change journal) and a fake account, compiled only without the `preview` feature, so the release APK can't use it (AR-08 AC-9). | A local HTTP server emulating Drive on the Mac, reached through `adb reverse` (needs `INTERNET` in the test APK) | every L4s, L1d and LA criterion |
| AP-2207 | **`tegg-sync` and AR-04's existing `SyncAdapter`.** `tegg-vault` already has `SyncAdapter` (`FolderSync`), which reports changed paths to the core. The plan adds a remote interface for Drive and later a peer. | Two levels. `tegg-sync` implements `SyncAdapter` (`name() = "drive"`) and reports the paths it writes. Below it, a `Remote` trait (list, changes since a token, download, create, update, trash, move, create folder, revisions) that the Drive adapter implements now and a peer adapter later. The engine never names Drive. | Extend `SyncAdapter` itself with the remote operations | AR-04 AC-5, FR-SYN-03 AC-48 |
| AP-2208 | **Where a synced vault lives, and FR-SYN-21.** If the separate sync app still syncs a shared-storage folder, built-in sync would mix two routes on one device, and Tegg can't detect the app (D-2004). D-2015 refuses private paths, and D-2016 shows the permission screen before anything. | Only vaults in Tegg's private storage (`files/vaults/<name>/`) sync. A shared-storage vault can't be paired: moving from the sync app means setting the vault up again from Drive (FR-SYN-21 AC-2), and the old folder is left for the owner to remove. A private vault needs no "All files access": the permission screen shows only for a remembered shared-storage vault, and it also offers `Sync a vault from Google Drive`. Settings says that uninstalling Tegg or clearing its data removes a private vault from the phone. | Allow pairing a shared-storage vault after the owner confirms the sync app is off for it | FR-SYN-21 AC-1, AC-2, FR-VLT-01 AC-30, AC-32 |
| AP-2209 | **The first pairing.** Which side wins when a local vault meets an existing Drive folder, and which Drive folders can be chosen. | AND-4 pairs only by downloading: the chooser's `Sync a vault from Google Drive`, a My Drive folder that holds `.tegg/vault.yml` (others refused with D-2035's text), a name, and a new empty private folder. The first run is RA22's no-record case: nothing wins, nothing is deleted, files that differ are kept both. Shared drives and "Shared with me" aren't offered. Uploading a vault made on the phone to a new Drive folder isn't in AND-4. | Also pair an existing local vault with a Drive folder by the same no-record rule (union, differing files kept both) | FR-VLT-01 AC-30, AC-31, FR-SYN-20 AC-7 |
| AP-2210 | **Drive items that aren't files.** Google Docs, Sheets, shortcuts and other Drive-only items have no bytes; Drive also allows names a phone file can't have (`/`, very long). | Never downloaded, changed, moved or trashed; a shortcut is never followed. Settings › Sync counts them (`{count} items Tegg doesn't sync`) and lists their names and kinds. Tegg never renames anything on Drive to make it fit. | Ignore them silently | FR-SYN-20 AC-11, RA20 |
| AP-2211 | **What syncs fully, on demand, or not at all.** Plan §3.4: notes, `.tegg/` and `.trash/` fully, `_attachments/` on demand. Open: non-Markdown files elsewhere, attachments inside `.trash/`, other hidden folders, OS files. | RA20: `.md` everywhere, `.tegg/**`, and `.md` under `.trash/` fully; every other non-Markdown file on demand; non-Markdown files under `.trash/` never downloaded (no Trash page on the phone); `.tegg-tmp`, other hidden folders (`.obsidian/`, `.git/`), `.DS_Store`, `Icon\r`, `desktop.ini` and `~$*` ignored on both sides. | `.trash/` fully, attachments included, as the plan's sentence reads | RA20, FR-SYN-20 AC-11, FR-VLT-03 AC-6 |
| AP-2212 | **Very large files.** A video in `_attachments/` could fill the phone or the data plan. | Files over 100 MB are never fetched by opening a note or by `Download all attachments`, only by a tap on `Download (<size>)`. Notes have no limit. | No limit; or a limit the owner sets in Settings | FR-VLT-03 AC-7 |
| AP-2213 | **How a not-downloaded attachment shows, and stays safe.** A missing local file would look like a broken embed and, worse, like a delete to upload. | The sync state lists Drive-only files, so links and embeds to them resolve. No stub file is written into the vault (it would sync and show in Obsidian). An embed shows a placeholder with the name, size and `Download`; opening a note fetches what it shows. A not-downloaded file is never a local delete. | Write zero-byte stub files and treat them as placeholders (FR-VLT-03 style) | FR-VLT-03 AC-6, AC-7, FR-ATT-01 AC-18 |
| AP-2214 | **The conflict copy Tegg writes.** The plan's "keep both" needs a name, and FR-SYN-04 lists a copy only with a shared `id` or a known name pattern plus ≥ 90 % equal lines. `(conflict …)` isn't a known pattern, so a copy of a file without `id` would never be listed. | D-176's name `<stem> (conflict <YYYY-MM-DD HH-mm>).<ext>` (the phone's time when found; ` (2)` if taken), the copy keeps Drive's bytes as they are (its `id` included). The phone lists every pair the engine made, from the sync state, whatever the `id`. FR-SYN-04 AC-2's hint list gains Tegg's own pattern on every platform, the Mac included. | Google Drive's own `Name (1)` style, which the Mac already knows (D-757) but which clashes with Drive's own copies | FR-SYN-20 AC-2, FR-SYN-04 AC-17 |
| AP-2215 | **Both sides changed a file under `.tegg/`.** A copy beside it (`.tegg/types/kniha (conflict …).yml`) would load as a new type, a new query or new pins, on the phone and on the Mac. | Drive's version goes to `.tegg/conflicts/<YYYY-MM-DD HH-mm>/<path below .tegg>`, which no loader reads, on any platform; the phone's stays in place. The phone's Conflicts lists it as `Settings file changed on this phone and elsewhere`, with Compare and keep one. | Drive's version wins in place, and the phone's is kept only in private storage until the owner chooses | FR-SYN-04 AC-18, AC-19 |
| AP-2216 | **Deletes, and a delete against an edit.** The plan: a delete follows only if the other side didn't change. Open: how Tegg deletes on Drive and on the phone, and what the owner sees when a delete is skipped. `VaultFs::remove_file` says notes are never deleted, only moved to `.trash/`. | On Drive, Tegg only sets `trashed: true`, never deletes for good (Drive keeps it for 30 days). On the phone, a Drive delete of a file unchanged since the last sync is a real delete through a new base-checked vault call, since Drive's trash keeps the file. A delete against an edit keeps the edited file on both sides and lists it in Conflicts (`Deleted elsewhere, changed on this phone`, `Changed elsewhere, deleted on this phone`) with `Keep` and `Move to trash`. | A Drive delete moves the phone's file into the vault's `.trash/` (which then syncs back as `.trash/<path>` on Drive) | FR-SYN-20 AC-3, FR-SYN-04 AC-17, AC-18 |
| AP-2217 | **A Drive delete that is half of a Mac save.** If the Mac client uploads Tegg's atomic write as a delete and a create, a run can see the delete before the create, and would delete the phone's file only to download it again (an open note would show "deleted"). | A run acts on a Drive delete (D8 delete, D9 re-upload) only when it starts at least 2 minutes after the delete was first seen, and only if the path is still missing on Drive. A file that appears meanwhile makes it D3 or D5, so a phone edit is never re-uploaded beside the Mac's new file. Revisit after OC-4 item 5: if the Mac client always updates in place, drop the wait. | Apply deletes at once | FR-SYN-20 AC-3, AC-4 |
| AP-2218 | **Two Drive files with one name.** Drive allows them, and they also come from names that differ only in Unicode form or letter case, and from two folders of one name. The plan says the adapter treats that as a conflict, but files are matched by path. | Names are compared in NFC and case-folded, as the vault's own rule. In a group, the file the record points to (else the oldest) is the path; each other is downloaded once as a conflict copy named by its `createdTime`, with a record pointing to its own Drive file, and listed in Conflicts. Two folders of one name are read as one; new files go into the older. Tegg renames, moves and trashes none of them unless the owner resolves a pair. | Skip the extra files and list them as not syncable | FR-SYN-20 AC-5, FR-FMT-12 AC-20 |
| AP-2219 | **The open note when both sides changed.** Plan: "the open note shows the merge". AND-3's banner compares the editor with the file on disk. | The run writes the conflict copy first, as for any note, so nothing depends on the page staying alive; then the open note shows AND-3's banner with `phone.conflict.syncText`, the copy as the other version. `Keep mine` and `Keep theirs` move the copy to `.trash/`; `Keep both` leaves the pair in Conflicts. A run first flushes the open note's pending edit. | The run writes nothing for the open note and holds Drive's bytes in memory for the banner | FR-SYN-03 AC-47 |
| AP-2220 | **A Drive change between the check and the upload.** Drive's API has no conditional update, so a Mac save landing in that moment would be replaced. | After each update, the run reads the file's revisions; a revision between the record's and its own is downloaded as a conflict copy and listed. Accept the rest of the window as D-84 does. Depends on OC-4 item 8. | Accept the window without the check (Drive's revision history still holds the version, but nobody is told) | FR-SYN-20 AC-10 |
| AP-2221 | **Moves.** A folder renamed on the Mac, or a note trashed on the phone, would otherwise be a delete plus a full new download or upload. | Within a run, a path that disappears while the same bytes appear at another path is a move: a local rename, or a Drive move of the same file ID. Not-downloaded files move by record only. | Treat moves as delete and create | FR-SYN-20 AC-9 |
| AP-2222 | **Offline, retries and rate limits.** | No network: the run ends with `Offline`, and saving goes on. 429, 403 `rateLimitExceeded` and 5xx: retry after 1, 2, 4, 8, 16 s, then end the run with `Google Drive is busy. Tegg will try again.`, keeping what was done. 403 `storageQuotaExceeded`: stop uploads, keep downloading, `Google Drive is full`. Offline is found by failed requests (no network-state permission). | A network-state listener (`ACCESS_NETWORK_STATE`) to start a run when the network returns | FR-SYN-20 AC-12, FR-SYN-07 AC-4 |
| AP-2223 | **Token expiry, revocation, sign-out.** | Access tokens refresh by themselves. `invalid_grant` stops sync with `Sign in to Google again` in the status line and Settings; editing goes on, nothing is deleted. `Sign out of Google` revokes the token at Google, deletes it and its key, and keeps the vault and the sync state, so signing in again with the same account resumes; another account can't see the folder and gets `The vault's Drive folder can't be found`. | Sign-out also drops the sync state (the next sign-in compares everything again, FR-SYN-20 AC-7) | FR-SYN-20 AC-15, FR-SET-01 AC-16, NFR-SEC-01 AC-8 |
| AP-2224 | **When sync runs.** The plan: on start, on return, after a save, on request; nothing while Tegg is closed. Open: the delay after a save, a vault left open for a long time, the last edit before leaving, and board Y1's switch. | RA21: start, return, 5 s after the last write, every 5 minutes in the foreground, `Sync now`, and on `hidden` an upload-only run that Android may stop (so the last edit usually reaches Drive before the Mac edits the same note). No service, scheduled work, alarm or boot receiver. Y1's `Sync on start and after saving` (on by default) turns every automatic trigger off, leaving `Sync now`. | No periodic run and no run on `hidden`, exactly the plan's four | FR-SYN-20 AC-13, RA21 |
| AP-2225 | **The status line and the app bar (board Y3).** Y3 draws an `Open sidebar` button at the app bar's left, against D-2402 (the drawer opens from `Menu` only), and a cloud icon at its right. | The status line below the app bar only while files move (`Syncing {count} files…`) and for states that need the owner (sign in, folder gone, Drive full); a tap opens Settings › Sync. No icon in the app bar, which keeps AND-2's and AND-3's app bar (Back, title, Save state, More actions); Y3's left button isn't adopted. | Y3's cloud icon at the app bar's right on every page, showing the status | FR-UX-07 AC-19, RA24 |
| AP-2226 | **What Y1 shows.** Y1 says `Synced 2 min ago · 7,214 files`. | `Last synced at {time} · {count} files`, the time absolute in the Date & time setting (as D-2403 chose over relative words); `{count}` counts paths in step on both sides. Extra lines only when not 0: attachments not downloaded, items Tegg doesn't sync (a list), changes not on Drive yet. The account's email comes from Drive's `about.get` (no extra scope). | The board's relative time | FR-SET-01 AC-15, RA23, RA24 |
| AP-2227 | **Phone speed (D-2010).** No phone targets exist yet (OC-1 hasn't run). | Report-only bounds on the emulator with `DirRemote`, failing only above them: a no-change run p95 ≤ 2 s; save to upload p95 ≤ 7 s; the first pairing of the generated vault ≤ 600 s; ≤ 3 s of CPU in 60 s idle. | No bounds until D-2010's targets | NFR-PERF-08 AC-3 |
| AP-2228 | **Removing a synced vault from the phone.** A private vault can't be deleted with a file manager, and Y1 has no such action. | `Remove from this phone` in Settings › Sync, refused while changes aren't on Drive or conflicts are open; it deletes the private folder, its index and its sync state, and leaves Drive alone. | Not in AND-4 (only uninstalling removes it) | FR-SET-01 AC-16 |
| AP-2229 | **Mobile data.** Neither the plan nor Y1 says whether sync waits for Wi-Fi. | No Wi-Fi-only switch in AND-4: attachments on demand keep the traffic small, and a network-state permission isn't needed. | A `Sync on Wi-Fi only` switch (needs `ACCESS_NETWORK_STATE`) | NFR-SEC-01 AC-6, RA23 |
| AP-2230 | **The vault's Drive folder renamed, moved, trashed or no longer shared.** | The pairing holds the folder's ID: a rename or move within My Drive keeps syncing, and Settings shows the new path. A trashed or unreachable folder stops sync with `The vault's Drive folder can't be found`; nothing on the phone is deleted. | Pair by path and stop on any rename | FR-SYN-20 AC-12, FR-SET-01 AC-15 |
| AP-2231 | **Conflicts' texts (board Y2).** Y2 says `Edited on this phone and on the Mac · 10:42` and `Deleted on the Mac, edited here · kept`. Tegg can't know the other device, and D-2510 asks for neutral wording. | RA25's texts: `Changed on this phone and elsewhere · {time}`, `Deleted elsewhere, changed on this phone · kept`, `Changed elsewhere, deleted on this phone · kept`; Y2's header line and footer as drawn. | Name Google Drive as the place: `Changed on Google Drive` | FR-SYN-04 AC-17, RA25 |
| AP-2232 | **Several synced vaults on the phone.** One vault is open at a time (D-35). | Only the open vault syncs; others sync when opened. Each has its own pairing and sync state. | Sync every paired vault on each trigger | RA21 |
