# Contract: Share to Tegg on Android (slice SH)

Implements [android-share.md](../acceptance/android-share.md) (FR-CAP-08; D-3540…D-3557, D-3560, D-3561…D-3581; plan
[android-share-plan.md](../archive/plans/android-share-plan.md), §9 over §2 and §8). It amends
[android-shell.md](android-shell.md) §2.1, §2.2, §6, §12, [android-phone.md](android-phone.md) §2.3,
[android-sync.md](android-sync.md) (the `Wrote` trigger) and [ms5-capture.md](ms5-capture.md) §2.2, §3. The Mac app,
the file format and the index don't change. Points still open are in §15 (AP-SH32…); §14 lists the contract's own
choices (CP-SHn).

## 1. Files

| File | What |
| --- | --- |
| `app/src-tauri/gen/android/app/src/main/AndroidManifest.xml` | the intent filters (§2) |
| `…/gen/android/app/src/main/java/app/tegg/desktop/MainActivity.kt` | hands intents to `ShareIntake` (§3.1) |
| `…/gen/android/app/src/main/java/app/tegg/desktop/ShareActivity.kt` | new: what other apps share to, hands the share to `MainActivity` (§3.1) |
| `…/gen/android/app/src/main/res/values/strings.xml` | `share_saved` = `Saved to Tegg` |
| `app/src-tauri/tegg-android/android/src/main/res/values/strings.xml` | the plugin's own `share_saved`, the same text (the library module can't see the app's resources) |
| `app/src-tauri/tegg-android/android/src/main/java/app/tegg/android/ShareIntake.kt` | new: hands a share over, reads and copies it (§3) |
| `…/TeggStoragePlugin.kt`, `tegg-android/src/lib.rs` | the plugin command `shareDone` and the push (§6) |
| `crates/tegg-core/src/share.rs` | new: the pending-share store and the save (§4, §7) |
| `app/src-tauri/src/{lib,commands,shell5b,shell6a,mobile,mobilesync,dto}.rs`, `build.rs`, `capabilities/android.json` | commands (§5) and the preview URL (§5.4) |
| `packages/doc/src/share.ts`, `capture.ts`, `index.ts` | the pure functions (§8) |
| `app/ui/src/ipc/share.ts`, `ipc/capture.ts`, `ipc/android.ts`, `ipc/types.ts` | the client |
| `app/ui/src/phone/ShareHost.tsx`, `ShareSheet.tsx`, `phone.css`, `i18n/catalog.ts`, `capture/TagField.tsx` | the UI (§9, §10) |
| `app/ui/test/fake-core.ts`, `app/ui/test/phone-writes.ts` | test surfaces (§11) |
| `tools/android/test-share/`, `tools/android/test-share.sh`, `qa.config.json`, `tools/qa/src/apk-check.ts` | the LA sender app and the APK checks (§12) |

## 2. Intent filters (AC-1)

Three filters on the `activity` `.ShareActivity`; `.MainActivity` has none of them and keeps only its launcher and
sign-in filters, and `launchMode="singleTask"`. `.ShareActivity` is labelled `@string/main_activity_title` (`Tegg`),
which is what the share and selection menus show. No new `uses-permission`.

| Actions (on `.ShareActivity`) | Category | `data android:mimeType` |
| --- | --- | --- |
| `android.intent.action.SEND` | `DEFAULT` | `text/plain`, `image/*`, `application/pdf` |
| `android.intent.action.SEND_MULTIPLE` | `DEFAULT` | `image/*`, `application/pdf` |
| `android.intent.action.PROCESS_TEXT` | `DEFAULT` | `text/plain` |

`.ShareActivity` (exported, `Theme.NoDisplay`, `excludeFromRecents`, empty `taskAffinity`) exists because an app may
start a share for a result (the selection menu always does), and Android then puts the started activity into that app's
task, `singleTask` or not. A `MainActivity` there would be a second one, and §6's `moveTaskToBack` would take the other
app along.

A mixed share arrives with type `*/*`, which Android matches against these filters; each file is judged by content (AP-SH26).

## 3. Receiving (Kotlin)

### 3.1 When an intent is taken (AC-2, AC-35)

`ShareIntake` is a Kotlin `object` in the plugin module. `ShareActivity` and `MainActivity` call it themselves, so a
share doesn't depend on the plugin being loaded yet:

```kotlin
object ShareIntake {
    /** From `ShareActivity.onCreate`: starts `target` with the share `from` was started with. */
    fun handOver(from: Activity, savedInstanceState: Bundle?, target: Class<out Activity>)
    /** From `onCreate`, after super: takes `intent` only when `savedInstanceState == null`. */
    fun onCreate(activity: Activity, savedInstanceState: Bundle?)
    /** From `onNewIntent`, after super. */
    fun onNewIntent(activity: Activity, intent: Intent)
}
```

An intent is **taken** when all of these hold:

1. its action is one of §2's three;
2. its flags don't include `FLAG_ACTIVITY_LAUNCHED_FROM_HISTORY`;
3. it came through `onNewIntent`, or through `onCreate` with `savedInstanceState == null`.

**Handing over.** `ShareActivity.onCreate` calls `handOver` and finishes at once without a result. `handOver` does
nothing when the activity is recreated, when its intent has `FLAG_ACTIVITY_LAUNCHED_FROM_HISTORY`, or for another
action. Otherwise it starts `MainActivity` with an explicit intent that carries:

- the action and the type, and `FLAG_ACTIVITY_NEW_TASK`;
- `EXTRA_TEXT`, `EXTRA_SUBJECT`, `EXTRA_TITLE` as plain strings and, for `PROCESS_TEXT`, `EXTRA_PROCESS_TEXT`; one that
  is missing or isn't text is left out;
- `EXTRA_STREAM` as received: one `Uri` for `SEND`, the list for `SEND_MULTIPLE`, whatever their scheme, so that §3.2
  records a refused one;
- a `ClipData` with the URIs that are another app's `content:` ones and for which Tegg holds a read grant, and then
  `FLAG_GRANT_READ_URI_PERMISSION`. No other URI is granted on (a start with the flag fails for one Tegg has no grant
  for). Without any, the `ClipData` is an empty text and there is no flag: a `ClipData` is always set, so that Android
  doesn't make its own from `EXTRA_STREAM`.

The grant passed on belongs to `MainActivity`, so it lasts after `ShareActivity` has finished. If a grant is still
refused, the share is handed over without one. Extras that can't be read never crash it: an unreadable stream extra
leaves the other fields, and if nothing can be read nothing is handed over. The three conditions above then apply to the
handed-over intent.

Any other intent is ignored by the intake; the sign-in redirect stays the plugin's `onNewIntent`. So a recreated
activity (rotation, "Don't keep activities", a dead renderer, `am kill` then Recents) and a start from Recents after
`am force-stop` take nothing, and a second share of the same content is a new intent and is taken.

Neither activity calls `setResult` (AC-7: nothing returns to the source field). The source app is not read or
recorded: no referrer, calling package or `ClipData` label (D-3545).

With `FLAG_DEBUGGABLE` the intake logs, tag `tegg`, without content, names or URIs: `tegg: share taken`,
`tegg: share ignored`, `tegg: share published`.

### 3.2 What is read

| Field | From |
| --- | --- |
| `action`, `mimeType` | `intent.action`, `intent.type` |
| `text` | `getCharSequenceExtra(EXTRA_TEXT)?.toString()` |
| `subject` | `getCharSequenceExtra(EXTRA_SUBJECT)?.toString()` |
| `title` | `getCharSequenceExtra(EXTRA_TITLE)?.toString()` |
| `processText` | `getCharSequenceExtra(EXTRA_PROCESS_TEXT)?.toString()` (`PROCESS_TEXT` only) |
| streams | `EXTRA_STREAM`: one `Uri` for `SEND`, the list for `SEND_MULTIPLE`, in its order |

Only `content:` URIs whose authority doesn't start with Tegg's own application id are opened; any other is recorded as
`unreadable` and never opened (CP-SH2).

### 3.3 Copying (AC-27, AC-29)

All intake work runs on **one** single-thread executor, in the order the intents came. It starts while the activity
holds the URI grant, so the copy doesn't depend on the sender later.

- The name is `OpenableColumns.DISPLAY_NAME`, or null.
- The bytes are streamed to the file. At 200 × 1024 × 1024 + 1 bytes the copy stops, the partial file is deleted and
  the file is recorded `tooLarge`. A file of exactly 200 × 1024 × 1024 bytes is kept.
- Any failure to open, read or write (a broken provider, a full phone) deletes the partial file and records
  `unreadable`.
- On the first use in a process, leftover `tmp-*` folders are deleted.
- When every file is done the entry is published by one rename (§4.1), then the page is told (§6).

## 4. The pending share on disk

Under `<files_dir>/share/` (app-private, FR-STO-07; `allowBackup="false"` already). Never in the vault.

### 4.1 Layout (written by Kotlin, a public interface: L4 tests write it)

```
share/
  seq                     the last number given (ASCII decimal)
  tmp-<n>/                an entry being copied
  0000000001/             a published entry; the name is the id: 10 digits, ascending = arrival order
    share.json            written once by Kotlin
    f0, f1, …             the copies, by index; a refused file has none
    draft.json            written by Rust (§4.2)
    journal.json          written by Rust (§7.3); internal
```

`share.json` (UTF-8; absent values are `null`):

```json
{ "v": 1, "action": "android.intent.action.SEND", "mimeType": "image/jpeg",
  "text": "…", "subject": null, "title": null, "processText": null,
  "files": [ { "name": "Truhlík.jpg", "size": 1234, "error": null } ] }
```

`files[i].error` is `null`, `"tooLarge"` or `"unreadable"`; `files[i]` belongs to `f<i>`.

The queue is the published entries in id order; the first is the current one (AC-39). There is no limit on their number.

### 4.2 The store (`tegg_core::share`, platform-neutral, AR-03)

```rust
pub enum Refusal { Unsupported, TooLarge, Unreadable }     // serde: "unsupported" | "tooLarge" | "unreadable"
pub struct PendingFile { pub index: usize, pub name: String, pub media_type: Option<String>,
    pub size: u64, pub pages: Option<u32>, pub error: Option<Refusal> }
pub struct ShareDraft { pub type_key: Option<String>, pub title: String, pub text: String,
    pub tags: Vec<String>, pub removed: Vec<usize>, pub note_id: String }   // serde camelCase, `type_key` as "type"
pub struct PendingShare { pub id: String, pub action: String, pub mime_type: Option<String>,
    pub text: Option<String>, pub subject: Option<String>, pub title: Option<String>,
    pub process_text: Option<String>, pub files: Vec<PendingFile>, pub draft: Option<ShareDraft> }

pub struct ShareStore;
impl ShareStore {
    pub fn open(dir: &Path) -> ShareStore;                       // <files_dir>/share
    pub fn ids(&self) -> Vec<String>;                            // published entries, ascending
    pub fn read(&self, id: &str) -> Option<PendingShare>;
    pub fn file(&self, id: &str, index: usize) -> Option<Vec<u8>>;   // accepted files only
    pub fn set_draft(&self, id: &str, draft: &ShareDraft) -> std::io::Result<()>;
    pub fn remove(&self, id: &str) -> std::io::Result<()>;       // the whole entry
}
```

`read` classifies each file that has no error:

- more than `MAX_MEDIA_BYTES` → `TooLarge`;
- else `media_info(bytes)` is `None` (a 0-byte file included) → `Unsupported`;
- else `media_type`, `pages` and `size` are filled.

A refused file's copy is deleted by the first `read`; the refusal stays on the entry. The type is decided by content,
never by name or the intent's MIME type (R72). A null or blank name becomes `image.<ext>` or `document.pdf`, the
extension from the content (AP-SH14); a refused file without a name is shown as `file`. Names are NFC.

All writes are temp file then rename. An entry whose `share.json` doesn't parse is removed.

## 5. IPC

### 5.1 The command lists (amends android-shell §2.1)

- `capture_context`, `capture_create`, `capture_links` join `commands::ANDROID` at their `DESKTOP` positions (after
  `daily_tasks`), leave RA2's group P1 and `ANDROID_EXCLUDED`, lose `#[cfg(desktop)]` and join the mobile handler.
  Every other capture-window command stays refused.
- Four Android-only commands join `ANDROID_ONLY` (and `ANDROID`, the handler, `build.rs`) after `sync_held`, in this
  order: `share_current`, `share_draft_set`, `share_discard`, `share_done`.
- `capabilities/android.json` gains `allow-capture-context`, `allow-capture-create`, `allow-capture-links` and the four
  `allow-share-*`. No other permission or capability file changes (AC-44).

### 5.2 Write and read (amends android-phone §2.3)

| List (`app/ui/test/phone-writes.ts` and `mobilesync.rs`) | Commands |
| --- | --- |
| `WRITE_COMMANDS` | `capture_create` (already), `share_discard` (it may remove files a failed save wrote) |
| `READ_COMMANDS` | `capture_context`, `capture_links` (already), `share_current`, `share_draft_set`, `share_done` |

`mobilesync.rs` adds `share_discard` to its list.

### 5.3 Commands and DTOs (serde, camelCase)

As built: the share DTOs are serde only, as the sync DTOs are, and `app/ui/src/ipc/share.ts` declares their TypeScript
forms by hand; `ipc/types.ts` does not change. Beside each entry's `share.json` the core keeps `files.json`: what each
copy is, decided from its bytes, and a refusal that outlives the deleted copy (`share.json` is never rewritten).

```ts
type ShareRefusal = 'unsupported' | 'tooLarge' | 'unreadable';
type ShareFileDto = { index: number; name: string; mediaType: string | null; size: number;
  pages: number | null; error: ShareRefusal | null };
type ShareDraftDto = { type: string | null; title: string; text: string; tags: string[];
  removed: number[]; noteId: string };
type ShareDto = { id: string; action: string; mimeType: string | null; text: string | null;
  subject: string | null; title: string | null; processText: string | null; files: ShareFileDto[];
  draft: ShareDraftDto | null; waiting: number /* entries after this one */; vaultMissing: boolean };
type ShareSaveDto = { id: string; files: number[] /* indices to save, share order */ };
```

| Command | Arguments | Returns | Errors (`IpcError.kind`) | Does |
| --- | --- | --- | --- | --- |
| `share_current` | | `ShareDto \| null` | `Io` | reconciles (§7.5), then the first entry. Never writes a vault file. `vaultMissing`: a vault is open but its folder is gone |
| `share_draft_set` | `{ id, draft }` | `void` | `NotFound`, `Io` | stores the sheet's values |
| `share_discard` | `{ id }` | `void` | `NotFound`, `Io` | §7.4 |
| `share_done` | `{ saved: boolean }` | `void` | `Io` | §6, after a save or a discard |
| `capture_create` | `{ vault, type, title, text, media?, share?: ShareSaveDto }` | `CapturedDto` | `NoVault`, `VaultChanged`, `NotFound` (no such entry, also one already saved), `UnsupportedType`, `NotACapture`, `Io` | without `share` as ms5-capture and ms6 §5; with it §7, and `media` is ignored. Desktop refuses `share` with `Unsupported` |
| `capture_context`, `capture_links` | as ms5-capture | | | unchanged |

`vault` is `capture_context().vault.id`. `text` is the whole note file without media embeds (§8.3). `title` is the
Title field, trimmed; `''` means no title (the note is `Untitled`, media get the `Capture <date> <n>` titles, D-624).
The test hook `TEGG_TEST_FAIL_CAPTURE=io` applies to the `share` path too.

After a `capture_create` with `share` or a `share_discard` has **finished** writing, the shell sends the sync worker
`Wrote` again (the trigger at invoke time comes before the files exist).

### 5.4 Picture previews

The sheet shows a picture through the existing `mediaUrl`: `mediaUrl('.share/<id>/<index>')`. The `tegg-media` handler
on Android answers that prefix from the store (`200`, the content's type) before it looks in the vault; an unknown id or
index, or a refused file, is `404`. The CSP doesn't change.

## 6. The plugin (amends android-shell §6)

**Push.** After an entry is published, the plugin calls
`window.__TEGG_NATIVE__ && window.__TEGG_NATIVE__.receive('share', {})` in the WebView. `native.ts`'s `receive` turns
kind `'share'` into the window event `tegg:share`. The push carries nothing and may be lost: the page subscribes first,
then asks `share_current`, and asks again on each `tegg:share` and when it becomes visible.

**`shareDone { toast: boolean, last: boolean }`** (`TeggAndroid::share_done(toast, last)`):

- `toast`: `Toast.makeText(applicationContext, R.string.share_saved, LENGTH_SHORT).show()`;
- `last` and a share was taken in this process since its last return: `activity.moveTaskToBack(true)` (the other app
  comes back; AP-SH33);
- otherwise Tegg stays.

It runs on the UI thread. With `FLAG_DEBUGGABLE` it logs `tegg: share toast` and `tegg: share return`.

`share_done { saved }` calls it with `toast = saved` and `last = ` the queue is empty.

## 7. Saving (core)

### 7.1 Interface

```rust
pub enum SaveStep { File(usize), Object(usize), Note }      // usize: the share index
pub enum Moment { Before, After }
pub struct ShareSave<'a> { pub type_key: &'a str, pub title: &'a str, pub bytes: &'a [u8],
    pub files: &'a [usize], pub now: SystemTime, pub zone_date: &'a str /* yyyy-MM-dd */ }

impl Core {
    /// The note's vault path (NFC).
    pub fn share_save(&self, store: &ShareStore, id: &str, req: ShareSave,
        hook: &dyn Fn(SaveStep, Moment) -> std::io::Result<()>) -> Result<String, CoreError>;
    pub fn share_discard(&self, store: &ShareStore, id: &str) -> Result<(), CoreError>;
}
/// The first entry after reconciling (§7.5); `core` is None with no vault open.
pub fn share_current(store: &ShareStore, core: Option<&Core>) -> Option<PendingShare>;
```

`hook` is the fault-injection seam. An `Err` from it ends the call at that point **as if the process had died**: no
cleanup, and the call returns `Io`. The shell passes a hook that always answers `Ok`.

### 7.2 What is written (AC-21…AC-26, AC-37)

`capture_create`'s checks first (type capturable, the bytes' `type`, `review`, `created`, D-595, D-604). Then:

1. Names are chosen for everything before anything is written: each pair by `media_names` (the owner title is the note's
   title, none when `title` is `''`), and the note by the free-stem rule (D-291), which also avoids the stems chosen for
   the objects. So a media object's `source` names the note that is written (AC-25).
2. For each file of `req.files`, in order: the attachment, then its object (`source` and titles as ms6 §3).
3. The note, last: `bytes`, followed (when there are files) by an empty line and one `media_link` paragraph per file, the
   same composition as `capture_create` with staged media today.
4. The entry is removed.

Every vault write is create-exclusive and atomic (`create_exact`); parent folders are created. `NameTaken` for a file or
object takes the next name; for the note, the pairs written by this entry are removed (§7.4's rule) and step 1 runs
again. Each write is indexed and reported (`VaultChanged`) as today. Nothing else in the vault is written: no `Tags/`
file, no `.tegg/` change.

### 7.3 The journal (D-3572; AC-33, AC-36)

`journal.json` records, **before** each write, the vault root, the note's path and `id`, and per file the planned
attachment path, a content hash of its bytes, the object path, the object's `id` and title and `source`; after a write,
that it is done.

A later `share_save` of the same entry:

- **reuses** a pair when its file is still in `req.files` and the object's title and `source` would be the same: an
  attachment at the planned path with the recorded hash, and an object at its path with the recorded `id`, are not
  written again; a missing half is written;
- **removes** (§7.4's rule) every other pair the journal holds, then plans it anew. This covers a file removed from the
  sheet and a changed title;
- when the vault root differs from the journal's, ignores the journal (the old vault is left as it is, AP-SH35).

The note's `id` comes from `ShareDraft.note_id`, which the UI keeps for the whole life of the entry (§9.3).

A real write failure (not the hook) leaves finished pairs, removes an attachment whose object couldn't be written
(trash-media AC-7), leaves no `.tegg-tmp` and no note, and returns `Io`; the entry and journal stay.

### 7.4 Discard (AC-27; D-3581)

`share_discard` removes what the journal says this entry wrote, when the journal's vault is the open one: an attachment
only while it has the recorded hash, an object only while it has the recorded `id` and is unchanged since written; plus
the `.tegg-tmp` files of the planned paths. Removal is `discard_checked` (not `.trash/`). Then the entry is removed. A
removal that fails leaves the entry and returns `Io`.

An attachment is removed only if this share wrote it, so the same bytes that came from outside (sync) stay: the journal
marks it "being written" before the write and "written" after it, and clears the mark when the write returns an error.
Removal needs one of the two marks and the recorded hash ("being written" is left by a process that died during the
write); an identical file found already at the path is taken over unmarked.

### 7.5 Reconcile (AC-36)

`share_current` looks at the first entry with a journal: if the file at the journal's note path (under the journal's
vault root), or an object of the open index, has the journal's note `id`, the capture is complete: the entry is removed
and the next one is looked at.

## 8. Pure functions (`@tegg/doc`, L1)

`packages/doc/src/share.ts`, exported from the index.

```ts
export type ShareFile = { index: number; name: string; mediaType: string | null; size: number;
  pages: number | null; error: 'unsupported' | 'tooLarge' | 'unreadable' | null };
export type ShareInput = {
  action: string;                 // the Android action string
  text?: string | null; subject?: string | null; title?: string | null; processText?: string | null;
  files?: ShareFile[];
};
export type ShareState = {
  kind: 'sheet' | 'nothing';      // 'nothing' is M1
  title: string; text: string; tags: string[];
  files: ShareFile[];             // accepted, share order
  refused: ShareFile[];           // share order
};
export function shareState(input: ShareInput): ShareState;
export function shareBody(text: string): string;
export function shareUrl(text: string): string | null;
export function shareCanSave(title: string, text: string, files: number): boolean;
export function shareNote(o: {
  type: { key: string; review: string; attributes: { key: string; type: string; default?: unknown;
    options?: { label: string; color?: string | null; state?: string | null }[] }[] };
  title: string; text: string; tags: string[]; template: string | null; now: string;
  newId: () => string; body?: string;
}): string;
```

### 8.1 `shareState` (RSH1; AC-3…AC-10, AC-28, AC-30)

**Inputs.** The source text is `processText` for `PROCESS_TEXT`, else `text`. It is taken as NFC with LF. The shared
title is `subject`, else `title`, the first that isn't blank; `PROCESS_TEXT` has none. It is NFC, trimmed, line breaks
as spaces.

**A title holds a link** (AP-SH11) when, ignoring case, it contains `http://`, `https://`, `www.`, or the host of a link
in the source text. A link is a run `http://…`, `https://…` or `www.…` up to white space or `<`, `>`, `"`, `“`, `”`, `„`.
The host is that link without scheme, user info, port, path, query and fragment, as written.

| Case | `title` | `text` | `tags` |
| --- | --- | --- | --- |
| no source text | the shared title if it holds no link, else `''` (AP-SH34) | `''` | `[]` |
| shared title without a link | the shared title, never cut | the whole source text | `[]` |
| shared title with a link | §8.2's *first words* | the whole source text | `[]` |
| no shared title, first non-blank line is one link and nothing else | the link's host | the source text with leading and trailing blank lines dropped, ending `\n` (CP-SH5) | `[]` |
| no shared title, otherwise | §8.2 on `captureParts` | the body | the title line's trailing tags |

With a source text that is blank, the "no source text" row applies.

**PDF title** (AP-SH13): when `title` would be `''`, the source text is blank, and there is exactly one accepted file,
a PDF, whose name without extension is not generic (`isGenericName`), `title` is that name. See AP-SH32: AC-9 and
`shares.json` say otherwise today.

**Files.** `files` are those with `error: null`, `refused` the others. `kind` is `'nothing'` when the source text is
blank and `files` is empty; then `title` and `text` are `''`.

### 8.2 The title from the text

- *From `captureParts`* (no shared title): `captureParts(text, () => null, { numbered: false, maxTitle: 80 })`.
- *First words* (a shared title with a link): the first non-blank line, trimmed; then one surrounding pair of quote
  marks is removed (`"…"`, `„…“`, `„…”`, `“…”`): both marks when the line starts and ends with them, the opening one
  alone when the line holds no closing mark of its pair (a quote over several lines); trimmed; then the cut. A line that
  is one link gives its host. No marker stripping, formatting or tags. Quote marks are removed only here (AP-SH36).
- **The cut** (D-3556, AP-SH12): a title of at most 80 code points (NFC) is kept. A longer one ends before the last
  space at index ≤ 80, trailing space dropped; with no such space, after 80 code points. No ellipsis.

`captureParts` gains a third argument; without it the behaviour is today's (desktop unchanged):

```ts
captureParts(text, linkTitle, opts?: { numbered?: boolean /* default true */; maxTitle?: number }): CaptureParts
```

- `numbered: false` (AP-SH19, the list-marker rule): a leading `12. ` or `12) ` is **not** a marker and stays in the
  title, also through the plain-text step (which would otherwise read it as an ordered list). Heading, quote, `-`, `*`,
  `+` and checklist markers are dropped as R57.
- `maxTitle`: when the title is longer it is cut as above, and the title line (marker and trailing tags removed) is the
  body's first paragraph, as when the line holds a link (`keptTitleLine: true`).

### 8.3 Saving values (AC-15, AC-21…AC-23)

- `shareBody(text)`: NFC, LF; `''` when blank, else ending in at least one `\n` (one is added if missing). Nothing else
  changes.
- `shareUrl(text)` (AP-SH15): the last line of `text` that, trimmed, is one `http://` or `https://` URL and nothing
  else; else null.
- `shareCanSave(title, text, files)`: `title.trim() !== '' || text.trim() !== '' || files > 0` (AC-18).
- `shareNote`: `newObject` with `capture: true`, `title` trimmed or `Untitled` when empty, `body` = `body` or
  `shareBody(text)`, and `values`: `url` = `shareUrl(text)` when not null and the type has an attribute with key `url`
  and type `url`; `tags` when not empty (NFC, no duplicate by `tagKey`). The title is not parsed again: no tags, no
  quick-add words, no `due` or `priority` (AC-12, AP-SH17).

The UI first runs `standardizeWith(<folder>/x.md, shareBody(text), captureIpc.links, false)` and passes the result as
`body`, as Quick Capture (D-3216, AP-SH30). `shareUrl` reads the field, not the converted body.

## 9. UI: the host

### 9.1 Where it lives

`ShareHost` is mounted by `App` once on Android, outside the branches for start screens, chooser and phone frame, so it
shows over any of them and keeps its state when they change. It takes the start state (`StartStateDto`) and a way to
open the chooser. It never changes the route and never unmounts the open note (AC-20). Before showing anything it calls
`commitFocusedProperty()` and blurs the focused element (a composing word is committed).

### 9.2 What it shows, for the current share

| Condition, in order | Shows |
| --- | --- |
| none pending | nothing |
| `shareState(share).kind === 'nothing'` | M1 |
| start `opening` | nothing yet |
| start `needsAccess` with a path | M3 |
| start `needsAccess` without a path, `none` or `failed`; or `vaultMissing` | M2 |
| start `open` | the sheet |

A newly arrived share doesn't replace the one shown (same `id` stays). After a save or a discard: `share_done`, then
`share_current`, and the next one is shown (AC-39, AC-40).

### 9.3 Values and the draft (AC-38)

On first showing: with no `draft`, the values are `shareState`'s, `type` is `capture_context().defaultType`, `removed`
is empty, and `noteId` is a new ULID. With a `draft`, the draft's values. A `type` that isn't in the context's types
becomes the default. `share_draft_set` is called 500 ms after the last change, when the page becomes hidden, and before
`capture_create`. The draft, not a new `shareState`, is what a restart shows.

## 10. UI: the sheet and messages

### 10.1 The sheet (AC-11…AC-19, AC-45)

`ShareSheet` is its own component (not `Sheet`, whose scrim closes it): a `.phone-sheet-layer` with scrim and
`role="dialog"`, `aria-modal="true"`, `aria-label` `Save to Tegg`, `tabIndex={-1}`. The dialog itself gets the focus on
open (AC-46). The rest of the app is `inert` while it is open. No Close button; the scrim and swipes do nothing.

In DOM order:

| Element | Hook | String key |
| --- | --- | --- |
| heading | `h2` | `share.heading` |
| type button | `button`, `aria-haspopup="menu"`, name `Type: {name}` | `capture.type` |
| type list | `menu` `capture.typeMenu` of `menuitemradio`, R55 order, no Daily Note, Tag, Image, PDF | |
| vault name | plain text, `data-user-content` | |
| Title | `textbox` named `Title`, one line, placeholder `Title` | `share.title` |
| Text | `textbox` named `Text`, multi-line, placeholder `Text` | `share.text` |
| files | `list` of `listitem`, only when there are files | |
| tags | `TagField` (combobox `Add tag…`, chips with `Remove #tag`), no autofocus | `capture.addTag`, `capture.removeTag` |
| footer | text | `share.footerInbox` or `share.footerType` |
| `Cancel`, `Save` | `button` | `share.cancel`, `share.save` |

- **Files.** Pictures (accepted `image/*` except `image/heic`, of up to 20 MB = 20 × 1024 × 1024 bytes) form one row that scrolls sideways, each an `img` with
  `alt` = name and a button `Remove {name}`; under it one line `{n} pictures · {size}` with `n` and the summed size of
  the pictures listed in that row (also for one: `1 picture · …`). PDFs, HEIC files and pictures over 20 MB are rows with a
  file icon, name, meta and `Remove {name}` (a large picture loads no preview, D-3588: its bytes would not fit in the
  WebView's Java heap):
  PDF `{pages} pages · {size}` (size alone when pages are unknown), a picture the size. `{size}` is `sizeText`
  (`media/format.ts`), pages `pdfMeta`.
- **Refused** (with at least one acceptable thing): one line per refused file, then `share.restCanBeSaved` once.
- **Footer.** Review type: `share.footerInbox`; else `share.footerType` with the type's plural (D-604).
- **Save** is `aria-disabled="true"` exactly when `!shareCanSave(title, text, listed files)`; a tap then does nothing.
- **Saving.** A second tap is ignored from the first. `Save` reads `Saving` with a spinner, `Save` and `Cancel` are
  `aria-disabled`, `share.keepOpen` shows in a `status`; Back does nothing (AP-SH21).
- **Failed** (M4; any error of `capture_create` or `capture_links`): everything stays, `share.failed` shows in an
  `alert`, `Save` reads `Try again` until a save succeeds. On `VaultChanged` the context is read again first.
- **Layout.** The sheet is at most the layout viewport's height; the fields scroll inside it and `Cancel` and `Save`
  stay at its bottom, above the keyboard (AC-16). Every button, field and `Remove` is at least 44 × 44 CSS px.

### 10.2 Back (AC-17)

The layer is registered with `pushLayer`. Its close, first match:

1. the type list is open → close it;
2. the tag suggestions are open → close them;
3. `nativeState().keyboard` → `hideKeyboard()`;
4. saving → nothing;
5. otherwise Cancel.

The layer stays registered in cases 1–4. `TagField` gains `onOpenChange?: (open: boolean) => void` and a way for the
sheet to clear its typed text (which closes the list); the desktop capture page is unaffected and gains no import.

### 10.3 Messages (AC-28…AC-32)

Each is a `role="dialog"`, `aria-modal`, named by its heading, with the same focus and discard rules as the sheet.

| | Heading | Lines | Buttons |
| --- | --- | --- | --- |
| M1 | `share.cantTake` | one line per refused file; `share.youCanShare` | `share.close` (discards) |
| M2 | `share.noVaultHeading` | `share.noVault`, `share.noVaultHelp` | `share.cancel`, `share.chooseVault` |
| M3 | `share.accessHeading` | `share.accessBody`, `share.vaultPath`, `share.kept` | `share.cancel`, `share.openSettings` |

- `Choose a vault` hides M2 (the share stays) and shows the chooser (`setChooser` when a vault is open). Its Back layer
  is pushed then, under any layer of the chooser: Back returns to M2. A vault that opens shows the sheet.
- `Open settings` calls `storage_access_settings`. Coming back is the existing `vault_start` re-check.
- Refused lines: `unsupported` → `share.refused`, `tooLarge` → `share.tooLarge`, `unreadable` → `share.unreadable`.

Cancel, Close and Back-as-Cancel: `share_discard`, then `share_done { saved: false }`.

### 10.4 Strings

| Key | English |
| --- | --- |
| `share.heading` | `Save to Tegg` |
| `share.title` | `Title` |
| `share.text` | `Text` |
| `share.footerInbox` | `Lands in the Inbox · unreviewed` |
| `share.footerType` | `Saves to {plural}` |
| `share.cancel` | `Cancel` |
| `share.save` | `Save` |
| `share.tryAgain` | `Try again` |
| `share.saving` | `Saving` |
| `share.keepOpen` | `Keep Tegg open until it’s done.` |
| `share.failed` | `Couldn’t save. Your text is kept.` |
| `share.cantTake` | `Tegg can’t take this` |
| `share.refused` | `“{name}” isn’t an image or PDF Tegg can add.` |
| `share.tooLarge` | `“{name}” is larger than 200 MB. Tegg takes files up to 200 MB.` |
| `share.unreadable` | `“{name}” couldn’t be read.` |
| `share.restCanBeSaved` | `The rest can be saved.` |
| `share.youCanShare` | `You can share text, links, pictures and PDFs.` |
| `share.close` | `Close` |
| `share.noVaultHeading` | `Open a vault in Tegg first` |
| `share.noVault` | `There is no vault on this phone to save to yet.` |
| `share.noVaultHelp` | `Choose or create one. What you shared is kept until you save it or cancel.` |
| `share.chooseVault` | `Choose a vault` |
| `share.accessHeading` | `Allow access to your notes` |
| `share.accessBody` | `Your vault is a folder on this phone. Android lets Tegg save there only when “All files access” is on.` |
| `share.vaultPath` | `Vault: {path}` |
| `share.kept` | `What you shared is kept until you save it or cancel.` |
| `share.openSettings` | `Open settings` |
| `share.removeFile` | `Remove {name}` |
| `share.pictures` | one `{count} picture · {size}`, other `{count} pictures · {size}` |
| Android `share_saved` | `Saved to Tegg` |

## 11. Test surfaces (L4, L5p)

- **L4** (`crates/tegg-core/tests/ac_share.rs`): write an entry as §4.1, then `ShareStore` and §7. The note `bytes` for a
  byte-exact case are `shares.json`'s `expected` with `{ID}` and `{NOW}` filled (L1 checks `shareNote` against the same
  strings). Until §7 is built the functions are stubs that compile and return `Io`, `None` or an empty list (TS-I1).
- **Fake core** (`app/ui/test/fake-core.ts`): `capture_context`, `capture_create` (with `share`), `capture_links` and the
  four share commands answer in the phone's main window.

```ts
type FakeShare = { intent: { action: string; type?: string; text?: string; subject?: string; title?: string; processText?: string };
  files?: { name: string | null; b64?: string; mediaType?: string | null; size?: number; pages?: number | null;
    error?: 'unsupported' | 'tooLarge' | 'unreadable' | null }[] };
// PhoneOptions gains: shares?: FakeShare[]      pending before the page loads
window.__teggShare = {
  arrive(s: FakeShare): void;                 // queues it and calls __TEGG_NATIVE__.receive('share', {})
  pending(): ShareDto[];                      // the queue, with drafts
  done: { saved: boolean }[];                 // every share_done
};
```

  A failed or held save is the existing `__teggFake.control` (`fail: 'Io'`, `hold`, `release()`), which the `share` path
  of `capture_create` honours. A reload of the page keeps the fake's queue (it stands for a restart). Previews are served
  from the fake's media base (`…/__media/.share/<id>/<index>`). The vault chooser and the start states are the existing
  Android fake's.

## 12. LA and APK

### 12.1 The sender app

`tools/android/test-share/` (its own Gradle project, like `test-ime`; emulator only, never referenced by the product),
application id `app.tegg.testshare`, debuggable, no permissions. `tools/android/test-share.sh build|install|uninstall`,
APK at `.verify/android/test-share.apk`; the `android-e2e` steps of `qa.config.json` build and install it.

- `ContentProvider` with authority `app.tegg.testshare.files`, not exported, `grantUriPermissions`, serving its
  `files/` folder; `DISPLAY_NAME` is the spec's name, no value when null.
- Exported activity `.Send`, one extra `spec` (base64 of UTF-8 JSON):
  `{ target, action, type, text?, subject?, title?, processText?, editable?, forResult?, files?: [{ file, name }] }`.
  With `forResult`, `SEND` and `SEND_MULTIPLE` are started for a result, as some apps do. `file` is a name in its `files/` folder (the test puts it there with `run-as`). It starts the intent with
  `setPackage(target)` and `FLAG_GRANT_READ_URI_PERMISSION` (and `ClipData` for the grant), and stays in front.
- For `PROCESS_TEXT` it shows an `EditText` (content description `source`) holding `processText`, starts for a result
  with `EXTRA_PROCESS_TEXT_READONLY = !editable`, and on the result shows `result:<code>`; the field keeps its text
  unless a text came back.

```
adb shell am start -n app.tegg.testshare/.Send --es spec <base64>
```

"The sender is stopped" is `am force-stop app.tegg.testshare`.

### 12.2 What LA reads

The page over CDP (§10's names); `run-as <id> ls files/share`; the vault's `fileState`; the resumed activity
(`dumpsys activity activities`); the log lines of §3.1 and §6 (the toast is asserted by `tegg: share toast` and the
string resource); `TEGG_TEST_FAIL_CAPTURE` through `test-env.json`.

### 12.3 `apk-check`

```ts
export function manifestIntentFilters(tree: string, activity: string):
  { actions: string[]; categories: string[]; mimeTypes: string[] }[];
```

`ApkFacts` gains `shareFilters` (the filters of the activity `…MainActivity`) and `shareActivityFilters` (those of the
activity `…ShareActivity`). Both the test and the release APK must hold §2's three action/type sets with `DEFAULT` on
`…ShareActivity`, none of the three actions on `…MainActivity` (AC-1), and no `app/tegg/testshare/` class. The filters
are checked when either fact is present. The permission lists are
unchanged (AC-44).

## 13. Existing tests that change (D-3575)

Trailer: `AC-Test-Change: slice SH registers capture_context, capture_create and capture_links on Android; approved-by: owner`.

| File and line (on this branch) | Change |
| --- | --- |
| `app/src-tauri/tests/ac_android_commands.rs:25` | `capture_context`, `capture_create` leave `P1` |
| `app/src-tauri/tests/ac_android_commands.rs:27-28` | `capture_links` leaves `P1` |
| `app/src-tauri/tests/ac_android_commands.rs:65-70` | `ONLY` gains the four share commands after `sync_held` |
| `app/src-tauri/tests/ac_android_commands.rs:197` | the message's count: twenty-seven |
| `app/test/android_platform.ac.test.ts:22` | `P1` loses the three |
| `app/test/android_phone.ac.test.ts:151` | `RA2` loses the three |
| `app/webkit/phone_quality.ac.test.ts:33` | `RA2_EXCLUDED` loses the three |
| `app/e2e-android/android_shell.ac.test.ts:141` | `capture_create` leaves the refused list |

Test helpers that change (not AC tests): `app/ui/test/phone-writes.ts` (§5.2), `app/ui/test/fake-core.ts` (§11).
Checked and expected to stay as they are: `capture_static.ac.test.ts`, `android_static.ac.test.ts`,
`android_edit.ac.test.ts`, `ac_android_sync.rs`, `tags_static.ac.test.ts`.

## 14. Contract choices (no owner decision needed)

| # | Choice | Reason |
| --- | --- | --- |
| CP-SH1 | The intake is called by `MainActivity`, not by the plugin's `load`/`onNewIntent` | an intent that arrives before the WebView exists isn't dropped |
| CP-SH2 | Only `content:` URIs of other apps are opened | a sender could otherwise make Tegg copy its own private files into the vault |
| CP-SH3 | One copy thread; an entry appears by one rename | the queue keeps arrival order and no half share is ever read |
| CP-SH4 | Only `EXTRA_STREAM` is read, never `ClipData` items | browsers put previews there that the owner didn't share |
| CP-SH5 | A first line that is only a link, with no shared title, gives the host and keeps the whole text, also when more lines follow | the rule of AP-SH16 applied to the whole case it describes |
| CP-SH6 | Save goes through `capture_create` with `share`, not a new command | D-3575 registers it, and one writer stays |
| CP-SH7 | The note's `id` lives in the draft | retry and restart use one `id` without the core rewriting the UI's bytes |
| CP-SH8 | A retry with another title or file list removes and rewrites the affected pairs | their `source` and titles follow the note; AC-33 allows one pair per file |
| CP-SH9 | The hook of `share_save` simulates death at any step | AC-26, AC-33 and AC-36 need it without killing a process |
| CP-SH10 | Previews through `tegg-media` under `.share/` | no CSP change and no file bytes through IPC |
| CP-SH11 | M1 comes before M2 and M3 | with nothing to save there is nothing to choose a vault for |
| CP-SH12 | `Wrote` is sent again after the write | the invoke-time trigger can run before the files exist (AC-42) |
| CP-SH13 | A file that keeps a wrong extension (a JPEG named `.tiff`) is stored under its name, as on the Mac | one naming rule (R72) |
| CP-SH14 | Other apps share to `.ShareActivity`, which hands over to `.MainActivity` (§2, §3.1) | a start for a result puts even a `singleTask` activity into the other app's task, so the return after Save took that app away too |

## 15. Points for the owner

Decided by the owner on 2026-12-23 ("Accept all four"): AP-SH33…AP-SH36 are D-3582…D-3585, each as proposed. AP-SH32 follows D-3564; the criteria and the fixture are fixed.

| # | Issue | Proposed answer |
| --- | --- | --- |
| AP-SH32 | **Conflict.** AC-9 says case `pdf` opens with an empty title (and `shares.json` `pdf.sheet.title` is `""`); D-3564 (AP-SH13) prefills the file name. | D-3564 holds (§8.1). Before the red tests: AC-9 and the fixture say `Rozpočet zahrady 2027`; AC-24's PDF note has that title. |
| AP-SH33 | D-3543 returns to "the app the owner came from". A share restored after a process death and opened from Tegg's icon has no such app. | Return only when a share arrived in this run of Tegg since the last return; otherwise stay in Tegg, with the toast (§6). |
| AP-SH34 | RSH1 doesn't say what a shared title does when files come with it and no text. | Use it when it holds no link, else empty (§8.1). |
| AP-SH35 | A save fails part-way, the owner opens another vault, then tries again or cancels. D-3581's "Cancel leaves nothing" can't reach the closed vault. | Leave the pairs in the first vault (they are valid objects); the retry writes a complete capture into the current one. |
| AP-SH36 | D-3562 strips quote marks "from the first line"; it isn't clear whether that also holds without a shared title. | Only when the shared title holds a link (D-3550); elsewhere the title is as R57 (§8.2). |
