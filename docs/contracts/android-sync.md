# Contract: Built-in Google Drive sync on the phone (slice AND-4)

**Status: accepted, 2026-12-06** (owner: "Approve all"; CP-1…CP-24 → D-2733…D-2756, CP-n → D-(2732+n), BRD v1.351;
the AC fixes they need are in `docs/acceptance/android-sync.md`). Written after OC-4 steps A…G
(`qa/manual/and-4-oc4-guide.md` § Results, 2026-12-05/06), as D-2700 asks. Step H (the 8-day sign-in check, item 2) is
still open; §18 lists what depends on it. §19 holds the points (CP-1…CP-24), now decided as proposed. **Amended
2026-12-06** (BRD v1.352) by CP-1's TLS spike (D-2757…D-2759, `spikes/android-tls/FINDINGS.md`) and the red-test
decisions D-2760…D-2784 (§21).

Public interfaces of slice AND-4, for the test author (D-61) and the build. ACs: `docs/acceptance/android-sync.md`
(approved 2026-12-04; RA20…RA27; FR-SYN-20 AC-1…AC-15, FR-SYN-21 AC-1, AC-2, FR-VLT-01 AC-30…AC-32, FR-VLT-03 AC-6, AC-7,
FR-ATT-01 AC-18, FR-SYN-02 AC-18, AC-19, FR-SYN-03 AC-46…AC-48, FR-SYN-04 AC-17…AC-19, FR-SYN-06 AC-60, AC-61, FR-SYN-07
AC-4, FR-FMT-07 AC-42, FR-FMT-12 AC-20, FR-STO-07 AC-18, AR-04 AC-5, AC-6, AR-03 AC-16, NFR-SEC-01 AC-6…AC-8, AR-08 AC-8,
AC-9, FR-SET-01 AC-15, AC-16, FR-UX-07 AC-19, FR-UX-03 AC-63, FR-UX-08 AC-32, FR-UX-05 AC-32, NFR-OTH-02 AC-30, NFR-PERF-08
AC-3, FR-UX-01 AC-11). Decisions: D-2000…D-2012 (plan `docs/plans/android-mvp-plan.md`), D-2700…D-2732 (the ACs'
AP-2200…AP-2232, BRD v1.350). Builds on [android-shell.md](android-shell.md) (AND-1: the command lists, the plugin,
`test-env.json`, the LA harness, `apk-check`), [android-phone.md](android-phone.md) (AND-2: the phone frame, routes, the
registry, the fake core of L5p; "AND-2 §n" below) and [android-edit.md](android-edit.md) (AND-3: the write list, the merge
banner, conflict resolution, the flush; "AND-3 §n"). The vault interface is [ms1-core.md](ms1-core.md) §3 and
`crates/tegg-vault/src/lib.rs`; the sync adapter is AR-04's `SyncAdapter` there.

The desktop does not change (AR-03 AC-12, FR-SYN-21 AC-1): `tegg-sync` is not a dependency of the desktop build's
commands, none of §10's commands is registered on the desktop, and the shared changes (§7) keep the desktop's results.
The two exceptions are shared on purpose: FR-SYN-04 AC-2's hint list gains Tegg's own `(conflict …)` pattern (D-2714) and
loaders ignore `.tegg/conflicts/` (D-2715), on every platform.

**Words.** As in the ACs: *Drive* is the remote of the layer; *the record* of a path is its sync-state entry; *changed*
means other bytes than the record (D-175: an mtime alone is not a change); *a settled run* ended with nothing left;
*zero transfers* means no download, create, update, trash or move request. *Key* of a path: NFC and lower-cased, the
vault's own name rule (§5.9).

## 1. Files

| Path | Owns |
| --- | --- |
| `crates/tegg-sync/` | the new platform-neutral crate (§2…§6, §8, §9); a member of the root `Cargo.toml` workspace |
| `crates/tegg-sync/src/lib.rs` | the public items of §2.2 |
| `crates/tegg-sync/src/remote.rs` | `Remote` and its types (§3) |
| `crates/tegg-sync/src/transport.rs` | `Transport` and its types (§4) |
| `crates/tegg-sync/src/rules.rs` | RA20's classes, names, the copy names (§5.2, §5.6, §5.9) |
| `crates/tegg-sync/src/engine/` | the run (§5): `scan.rs`, `plan.rs`, `exec.rs`, `copies.rs`, `status.rs` |
| `crates/tegg-sync/src/state.rs` | the sync state on disk (§6) |
| `crates/tegg-sync/src/sched.rs` | `Scheduler`, RA21 (§5.12) |
| `crates/tegg-sync/src/overlay.rs` | `SyncedFs`, the `VaultFs` that lists Drive-only files (§5.10) |
| `crates/tegg-sync/src/adapter.rs` | `DriveSync`, AR-04's `SyncAdapter` named `drive` (§5.1) |
| `crates/tegg-sync/src/drive/` | the only module that names Drive (AR-04 AC-5): `remote.rs`, `auth.rs`, `hosts.rs`, `errors.rs`, `upload.rs` (§8) |
| `crates/tegg-sync/src/fakes/` | feature `fakes`: `MemRemote`, `StubTransport`, `DirRemote`, `FakeClock` (§9) |
| `crates/tegg-vault/src/lib.rs`, `local.rs`, `mem.rs` | §7.1's new calls |
| `crates/tegg-core/src/lib.rs` | `Core::open_on` (§7.2) |
| `crates/tegg-index/src/lib.rs` | `copy_bases` gains Tegg's pattern (§7.3) |
| `app/src-tauri/src/mobilesync.rs` | the Android shell's sync: commands, the worker, the private vaults, the setup (§10) |
| `app/src-tauri/src/transport.rs` | `ReqwestTransport`, Android only (§10.6) |
| `app/src-tauri/src/commands.rs` | `ANDROID_ONLY`, `ANDROID` gain §10.1's commands |
| `app/src-tauri/src/mobile.rs` | the start flow opens private vaults without access (§10.4); `TEGG_TEST_REMOTE` (§10.9) |
| `app/src-tauri/src/dto.rs` | §10.2's DTOs; `RecentVaultDto.synced` |
| `app/src-tauri/tegg-android/` (Kotlin `TeggStoragePlugin`) | `signIn`, `tokenPut`, `tokenGet`, `tokenDrop` (§11) |
| `app/src-tauri/gen/android/app/src/main/AndroidManifest.xml`, `app/build.gradle.kts` | the redirect filter, `INTERNET` in the release APK only (§11.3) |
| `app/ui/src/ipc/sync.ts` | the client calls and event listeners (§10.1, §10.3) |
| `app/ui/src/phone/sync.ts` | pure functions: `statusView`, `phoneConflictRows`, `attachmentLabel`, `formatSize` (§12.1) |
| `app/ui/src/phone/SyncSettings.tsx` | `settings/sync`, `settings/sync/skipped` (§12.3) |
| `app/ui/src/phone/SyncSetup.tsx` | `sync/setup` (§12.4) |
| `app/ui/src/phone/SyncStatusLine.tsx`, `SyncMark.tsx` | the status line; a note's `Syncing` (§12.5) |
| `app/ui/src/phone/AttachmentPlaceholder.tsx` | the not-downloaded figure (§12.6) |
| `app/ui/src/phone/ConflictResolve.tsx`, `MergeBanner.tsx`, `PhoneSettings.tsx`, `Drawer.tsx`, `chooser.ts`, `routes.ts`, `commands.ts` | §12.2, §12.7, §12.8 |
| `app/ui/src/i18n/catalog.ts` | RA27's keys and §12.9's |
| `app/scripts/release-plan.mjs`, `release.mjs`, `android-test.mjs` | the client ID and `tegg.internet` (§15.1) |
| `tools/qa/src/apk-check.ts` | separate release and test permission lists, the background rules (§15.3) |
| `app/webkit/phone-sync.ts` | the L5p fake of the sync commands (§13.2) |
| `app/e2e-android/helpers/drive.ts` | the LA helpers over `DirRemote` (§13.3) |
| `tests/fixtures/vaults/sync/`, `tests/fixtures/sync/drive/` | §14 |

## 2. The crate `tegg-sync` (AR-03, AR-04, D-2705, D-2707)

### 2.1 Dependencies and rules

- Normal dependencies: `tegg-vault`, `tegg-format`, `serde`, `serde_json`, `chrono`, `chrono-tz`, `md-5`, `sha2` (PKCE),
  `blake3` (the record's `hash`, the multipart boundary; D-2770), `base64`, `url` (parsing only). No `tauri*`, `android*`, `jni`, `reqwest`, `hyper`, `rustls`, `native-tls`, `tokio`,
  `ureq`, socket or TLS crate (AR-03 AC-16; the check is `cargo tree -p tegg-sync -e normal,build`).
- No `std::fs` and no `std::net` in `crates/tegg-sync/src/` (AR-04 AC-6, AR-04 AC-1's existing check extended to the crate).
  Vault files go through `tegg_vault::Vault` / `VaultFs`; machine-local files through `tegg_vault::{write_local_file,
  read_local_file, append_local_file, remove_local_path, list_local_dir, create_local_dir}`.
- Outside `src/drive/`, no source names `googleapis`, `md5Checksum`, `mimeType` or `pageToken` (AR-04 AC-5's L0 check,
  comments stripped as in `crates/tegg-vault/tests/ac_vault_static.rs`).
- Feature `fakes` (off by default) compiles `src/fakes/`. The crate's own tests enable it through a dev-dependency on
  itself. The app enables it on Android only and uses it only under `cfg(not(feature = "preview"))` (§10.9, CP-17).
- Builds on the Mac host and in `android-check` (AR-03 AC-16); its tests run headless.

### 2.2 Public items

```rust
pub use remote::{Remote, RemoteId, RemoteEntry, EntryKind, Change, ChangePage, Cursor, Revision, Account, RemoteError, RemoteOp};
pub use transport::{Transport, HttpRequest, HttpResponse, Method, TransportError};
pub use rules::{classify, PathClass, SkippedKind, unsyncable_name, conflict_copy_path, stamp, key};
pub use engine::{Engine, EngineOptions, RunMode, RunReport, RunOutcome, Transfers, SyncStatus, Progress,
                 Hooks, HookPoint, Crash, SyncConflict, ConflictKind, Keep, SkippedItem, RemoteOnly, FetchError};
pub use state::{StateStore, Pairing, SyncSettings, STATE_SCHEMA};
pub use sched::{Scheduler, Trigger, Start};
pub use overlay::SyncedFs;
pub use adapter::DriveSync;
pub use clock::{Clock, SystemClock};
pub mod drive;                       // DriveRemote, DriveAuth, TokenStore, allowed_url (§8)
#[cfg(feature = "fakes")] pub mod fakes;   // MemRemote, StubTransport, DirRemote, FakeClock (§9)
```

## 3. The `Remote` trait (D-2707)

The engine's only view of Drive. A peer adapter can implement it later (plan §8). Every call is blocking and may be
called from any thread.

```rust
#[derive(Clone, Debug, PartialEq, Eq, Hash, PartialOrd, Ord, Serialize, Deserialize)]
pub struct RemoteId(pub String);
#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
pub struct Cursor(pub String);

#[derive(Clone, Debug, PartialEq, Eq)]
pub enum EntryKind { Folder, File, Unsyncable(SkippedKind) }   // a Doc, a Sheet, a shortcut, … (RA20)

#[derive(Clone, Debug, PartialEq, Eq)]
pub struct RemoteEntry {
    pub id: RemoteId,
    pub name: String,              // as the remote spells it: NFD, `/`, any length (FR-FMT-12 AC-20)
    pub parent: Option<RemoteId>,  // the first parent; None when it has none the caller can see
    pub kind: EntryKind,
    pub size: Option<u64>,         // None for folders and Unsyncable items
    pub checksum: Option<String>,  // lowercase hex MD5 of the content; None for folders and Unsyncable items
    pub created: String,           // RFC 3339, UTC
    pub modified: String,          // RFC 3339, UTC
    pub trashed: bool,
}

pub struct Change { pub id: RemoteId, pub entry: Option<RemoteEntry> }   // None: removed or no longer visible
pub struct ChangePage { pub changes: Vec<Change>, pub next: Option<Cursor>, pub new_start: Option<Cursor> }
pub struct Revision { pub id: String, pub checksum: Option<String>, pub size: Option<u64>, pub modified: String }
pub struct Account { pub email: String, pub account_id: String }

pub enum RemoteError {
    Offline,          // no connection, DNS failure, connect or read timeout (D-2722)
    Busy,             // 429, 403 rate limits, 5xx: the engine retries (§5.11)
    Full,             // 403 storageQuotaExceeded on an upload
    NotFound,         // 404
    NeedsSignIn,      // invalid_grant, or 401 after one refresh (D-2723)
    CursorInvalid,    // the change token isn't accepted (FR-SYN-20 AC-8)
    Denied(String),   // any other 403
    Other(String),
}

pub trait Remote: Send + Sync {
    fn account(&self) -> Result<Account, RemoteError>;
    fn root(&self) -> Result<RemoteId, RemoteError>;                              // My Drive
    fn get(&self, id: &RemoteId) -> Result<RemoteEntry, RemoteError>;
    fn children(&self, folder: &RemoteId) -> Result<Vec<RemoteEntry>, RemoteError>;   // not trashed, every page
    fn folders(&self, parent: &RemoteId) -> Result<Vec<RemoteEntry>, RemoteError>;    // child folders only (setup)
    fn find(&self, folder: &RemoteId, name: &str) -> Result<Vec<RemoteEntry>, RemoteError>; // exact name, not trashed
    fn start_cursor(&self) -> Result<Cursor, RemoteError>;
    fn changes(&self, cursor: &Cursor) -> Result<ChangePage, RemoteError>;           // one page
    fn download(&self, id: &RemoteId, out: &mut dyn std::io::Write) -> Result<u64, RemoteError>;
    fn create(&self, parent: &RemoteId, name: &str, bytes: &[u8]) -> Result<RemoteEntry, RemoteError>;
    fn update(&self, id: &RemoteId, bytes: &[u8]) -> Result<RemoteEntry, RemoteError>;
    fn create_folder(&self, parent: &RemoteId, name: &str) -> Result<RemoteEntry, RemoteError>;
    fn move_to(&self, id: &RemoteId, from: &RemoteId, to: &RemoteId, name: &str) -> Result<RemoteEntry, RemoteError>;
    fn trash(&self, id: &RemoteId) -> Result<RemoteEntry, RemoteError>;               // trashed = true, never a delete
    fn revisions(&self, id: &RemoteId) -> Result<Vec<Revision>, RemoteError>;         // oldest first
    fn download_revision(&self, id: &RemoteId, rev: &str, out: &mut dyn std::io::Write) -> Result<u64, RemoteError>;
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum RemoteOp { Account, Root, Get, Children, Folders, Find, StartCursor, Changes, Download, Create, Update,
                    CreateFolder, Move, Trash, Revisions, DownloadRevision }
impl RemoteOp { pub fn is_transfer(self) -> bool }  // Download, Create, Update, Trash, Move, CreateFolder, DownloadRevision
```

There is no permanent delete in the trait, in any implementation or in the Drive adapter (FR-SYN-20 AC-3, D-2716).
`RemoteOp` is what the fakes log; "zero transfers" in a test is "no logged op with `is_transfer()`".

## 4. The `Transport` trait (D-2705)

Requests and responses as data. The Android shell implements it (§10.6); tests use `StubTransport` (§9.2). The desktop
has none.

```rust
pub enum Method { Get, Post, Patch, Put }        // no DELETE: no request can delete anything (FR-SYN-20 AC-3)
pub struct HttpRequest { pub method: Method, pub url: String, pub headers: Vec<(String, String)>, pub body: Vec<u8> }
pub struct HttpResponse { pub status: u16, pub headers: Vec<(String, String)>, pub body: Vec<u8> }
pub enum TransportError { Offline, Timeout, Refused(String) /* not allowed, before any socket */, Other(String) }

pub trait Transport: Send + Sync {
    fn send(&self, req: &HttpRequest) -> Result<HttpResponse, TransportError>;
    /// Streams the body into `out` (downloads); the returned response has an empty body. Default: `send`, then write.
    fn send_to(&self, req: &HttpRequest, out: &mut dyn std::io::Write) -> Result<HttpResponse, TransportError> { … }
}
```

`drive::allowed_url(url: &str) -> bool` (pure, in `src/drive/hosts.rs`): true only for `https:` URLs whose host is
exactly `www.googleapis.com` or `oauth2.googleapis.com` (compared lower-cased), with no user info, no port other than
the default (`:443` is the URL without a port, as the URL parser reads it) and no IP literal (D-2757). Every
implementation calls it before anything else and answers `Refused` when false (NFR-SEC-01 AC-7). Redirects are never
followed: a 3xx is returned as a response, and the adapter maps it to `Other`. No implementation logs headers or bodies
(NFR-SEC-01 AC-8).

## 5. The engine

### 5.1 Shape (D-2707)

```rust
pub struct EngineOptions {
    pub remote: Arc<dyn Remote>,
    pub state_dir: PathBuf,                    // files/sync/<vault key>/ (§6)
    pub clock: Arc<dyn Clock>,
    pub tz: chrono_tz::Tz,                     // the copy names' local time (§5.6)
    pub hooks: Option<Arc<dyn Hooks>>,         // tests only (§9.4)
    pub report: Option<Arc<dyn Fn(Vec<String>) + Send + Sync>>,  // paths written, for the core (set by DriveSync)
    pub progress: Option<Arc<dyn Fn(Progress) + Send + Sync>>,   // §5.13
}
pub enum RunMode { Full, UploadOnly, FirstRun }

impl Engine {
    pub fn open(opts: EngineOptions) -> Result<Engine, std::io::Error>;          // loads §6; a bad state is "lost" (§6.3)
    pub fn overlay(&self, inner: LocalFs) -> SyncedFs;                            // the vault's VaultFs (§5.10; D-2761)
    pub fn pair(&self, p: Pairing) -> std::io::Result<()>;                        // writes pairing.json (§6.1)
    pub fn first_run(&self, root: &Path, dirs: &AppDirs) -> RunReport;            // FR-VLT-01 AC-30, AC-31 (§5.8)
    pub fn run(&self, vault: &Vault, mode: RunMode) -> RunReport;                 // one at a time; a second call waits
    pub fn fetch(&self, vault: &Vault, path: &str, tap: bool) -> Result<(), FetchError>;   // §5.10
    pub fn pending(&self, vault: &Vault) -> usize;                                // stat only, hashes only what moved (RA23)
    pub fn status(&self) -> SyncStatus;
    pub fn conflicts(&self) -> Vec<SyncConflict>;
    pub fn keep(&self, vault: &Vault, path: &str, keep: Keep) -> Result<(), VaultError>;  // §5.7
    pub fn skipped(&self) -> Vec<SkippedItem>;
    pub fn remote_only(&self) -> Vec<RemoteOnly>;                                 // { path, size }
    pub fn files_in_step(&self) -> usize;                                         // RA23's `{count} files`
    pub fn last_synced(&self) -> Option<String>;                                  // RFC 3339 with offset
    pub fn settings(&self) -> SyncSettings;  pub fn set_settings(&self, s: SyncSettings) -> std::io::Result<()>;
}

pub struct RunReport { pub outcome: RunOutcome, pub transfers: Transfers, pub written: Vec<String>, pub new_conflicts: Vec<SyncConflict> }
pub enum RunOutcome { Settled, Stopped(SyncStatus), Crashed }
pub struct Transfers { pub downloads: usize, pub creates: usize, pub updates: usize, pub trashes: usize,
                       pub remote_moves: usize, pub local_moves: usize, pub local_deletes: usize, pub copies: usize }
pub enum SyncStatus { UpToDate, Syncing { remaining: usize }, Offline, Retrying, Paused, NeedsSignIn, FolderGone,
                      DriveFull, SignedOut, NotPaired }
```

`DriveSync` (`adapter.rs`) implements `tegg_vault::SyncAdapter`: `name()` is `"drive"`; `start(sink)` keeps the sink, and
the engine calls it with every vault path it wrote, renamed (both paths) or deleted, right after the write (AR-04 AC-3,
FR-SYN-03 AC-48). `DriveSync::new(engine: Arc<Engine>)`. The shell passes it in `CoreOptions::sync`. No change to
`tegg-index`, `tegg-jobs` or the editor for this (AR-04 AC-5).

### 5.2 What syncs (RA20; D-2710, D-2711)

`rules::classify(path) -> PathClass { Full, OnDemand, NeverDownloaded, Ignored }`, on the vault-relative NFC path:

1. `Ignored`: a name ending `.tegg-tmp`; `.DS_Store`, `Icon\r`, `desktop.ini`, `~$*`; any path with a component that
   starts with `.` other than a first component `.tegg` or `.trash`.
2. `Full`: under `.tegg/` (any file); a name ending `.md` (case-insensitive) anywhere else, `.trash/` included.
3. `NeverDownloaded`: any other file under `.trash/`.
4. `OnDemand`: every other file.

`rules::unsyncable_name(name, siblings_folders) -> Option<SkippedKind>`: holds `/` or NUL, is longer than 255 UTF-8 bytes
(after NFC), is `.` or `..`, or (key-equal) names a sibling folder while being a file. `SkippedKind` is `Doc`, `Sheet`,
`Slides`, `Form`, `Drawing`, `Shortcut`, `GoogleOther` (any other Drive-only type) or `Name`. The adapter gives the type
kinds (§8.2); the engine gives `Name`. A skipped item is never downloaded, uploaded, changed, moved or trashed, and a
shortcut's target is never read (FR-SYN-20 AC-11). The engine also never descends into a folder whose name is skipped.

### 5.3 The Drive view

The state keeps a **folder map** (`id → { parent, name }`) of every folder under the vault folder, and the vault
folder's own id (the pairing, D-2730). A Drive entry is inside the vault when its parent chain reaches the vault folder
through the map; its Drive path is the chain's names, each NFC'd.

- **No cursor** (the first run, a lost state, `CursorInvalid`): `start_cursor()` first, then a breadth-first walk with
  `children()` from the vault folder. The cursor is taken before the walk, so nothing that changes during it is missed.
- **A cursor**: `changes()` page by page until a page has `new_start`. Each change updates the map and the entry. A file
  whose new parent isn't in the map has left the vault (FR-SYN-20 AC-8: counts as deleted there). A folder that enters
  the map from outside is walked with `children()` (its files don't appear in the change list). A change for the vault
  folder itself updates its name (Settings' path, D-2730); `trashed: true` or a removal of it stops the run with
  `FolderGone` (FR-SYN-20 AC-12). A change for a folder of the stored ancestor chain (§6.1 `ancestors`) re-reads the
  chain with `get()` for Settings' `Drive folder`.
- A run with one Drive edit sends exactly one `changes()` (one page) and one `download()` (FR-SYN-20 AC-8). There is no
  per-run `get()` of the vault folder.
- The new cursor is saved only when a run is settled (§6.2). A cut run reads the same changes again; that is harmless,
  because every applied step was journalled.

### 5.4 The local scan

`Vault::entries()` (one listing), filtered by `classify`. For each file: `stat` only. When `(mtime_ns, size)` equals the
record's, the file is unchanged and its content is never read (FR-SYN-06 AC-60). Otherwise it is read once for BLAKE3
(and MD5 when §5.5 needs it); equal BLAKE3 means unchanged, and the record's mtime is refreshed (a `touch`). Drive-only
files of the overlay (§5.10) are not local files. The run first asks the page to flush (§10.5); the scan starts after.

### 5.5 The decision table (RA22; D-2714…D-2721)

Paths are paired by key (§5.9). Drive's side is "changed" when its `checksum` differs from the record's; local "changed"
when BLAKE3 differs from the record's. Same bytes across the sides means local MD5 = Drive `checksum` and equal size.

| RA22 | Local | Drive | Engine step |
| --- | --- | --- | --- |
| D1 | unchanged | unchanged | none |
| D2 | changed | unchanged | `update(record.id)`; then the revisions check (§5.8) |
| D3 | unchanged | changed | download (§5.6 "download") with the record's local version as base |
| D4 | changed | changed, same bytes | record only |
| D5 | changed | changed, other bytes | conflict copy (§5.6), then `update(record.id)` with the local bytes, then the revisions check |
| D6 | deleted | unchanged | `trash(record.id)` |
| D7 | deleted | changed | download to the path (base: absent); conflict row `DeletedHere` |
| D8 | unchanged | deleted | `Vault::delete_checked(path, record version)` (§7.1); a `Conflict` there makes it D9 |
| D9 | changed | deleted | `create()` at the path's Drive folder; conflict row `DeletedElsewhere` |
| D10 | deleted | deleted | the record is dropped |
| D11 | new | absent | `find(folder, name)` first: a file with the same bytes is adopted (record only); other bytes make it D14; none: `create()` |
| D12 | absent | new | Full: download (base: absent); OnDemand, NeverDownloaded: record only |
| D13 | new | new, same bytes | record only |
| D14 | new | new, other bytes | as D5, with no `update` before the copy exists |
| D15 | OnDemand, not downloaded | any | record only (size, checksum, path); never a local write or delete |
| D16 | present, no record | present | same bytes: record; other bytes: as D5 |
| D17 | one side, no record | — | copied to the other side; nothing is deleted or trashed on either side |

"Deleted on Drive" is: trashed, removed, or moved out of the vault folder. The run that sees it acts on it (CP-3 →
D-2735: D-2717's 2-minute wait is dropped, as D-2717 foresaw once OC-4 found updates in place). The state keeps no
`gone` map.

**Upload-only runs** (`RunMode::UploadOnly`, RA21's `hidden`) read the change list but download nothing: they do D2, D6,
D11 and phone moves only for paths whose Drive side is unchanged, and leave every other path for the next full run
(FR-SYN-20 AC-13).

**The first run** of a pairing (`FirstRun`, §5.8) and any run before `pairing.first_run_done` is true send no create,
update, trash, move or folder create (FR-VLT-01 AC-31).

### 5.6 Writes on each side

- **Download** (FR-SYN-02 AC-18): `Vault::stage_new(path, "sync", reader)` streams Drive's bytes into
  `.<name>.sync.tegg-tmp` and syncs it; the hook `BeforeCommit` runs; then `Vault::commit_staged(staged, base)` (§7.1)
  checks, under the vault lock, that the target still has `base` (or is absent for `None`) and renames the temp file over
  it. A refused commit removes the temp file and treats the path as D5 in the same run (FR-SYN-03 AC-46). The record is
  saved after the rename (journal, §6.2).
- **Upload**: the bytes come from `Vault::read`, and the record keeps the BLAKE3 of exactly those bytes, so an autosave
  after the read is uploaded by the next run (FR-SYN-03 AC-46). After `create`/`update`, the response's `checksum` must
  equal the MD5 of the bytes sent; a mismatch is `Other` and the run retries that step once (FR-FMT-07 AC-42).
- **Conflict copy** (D5, D14, D16; D-2714, AP-2219's order): (1) download Drive's version into a new local file at
  `conflict_copy_path(path, stamp, taken)`; (2) `create()` it on Drive beside the original; (3) only then `update()` the
  original with the local bytes. The copy is Drive's bytes exactly, its `id` included. Its record points to its own new
  Drive file. A conflict row `Both` is added (§5.7). A second run makes no second copy: after step 3 both sides agree.
- `rules::stamp(now: &DateTime<FixedOffset>, tz: Tz) -> String` is `YYYY-MM-DD HH-mm` in `tz` (the engine passes
  `EngineOptions::tz`) at the moment the run found the conflict (D-2762).
  `conflict_copy_path("Pages/Výlet.md", "2026-10-14 12-00", taken)` = `Pages/Výlet (conflict 2026-10-14 12-00).md`, or
  ` (2)`, ` (3)`, … before the extension when taken (key-compared). A name without an extension gets the suffix at the
  end. Under `.tegg/` (D-2715) it is `.tegg/conflicts/<stamp>/<path below .tegg>`, with ` (2)` on the stamp folder when
  that file is taken. The copy name never exceeds FR-FMT-08's 200 bytes: the stem is cut at a character boundary first.
- **Local delete** (D8; D-2716): only `Vault::delete_checked` (§7.1), never `trash`: Drive's trash keeps the file.
- **Remote delete** (D6): only `trash()`.
- **Moves** (D-2721; **CP-5**): a Drive move or rename of a recorded id (same id, new parent or name) is a local
  `Vault::move_checked(from, to, base)` (§7.1), with zero bytes downloaded; content rules then apply at the new path. A
  Drive folder rename moves every record under it the same way (one `move_checked` per file, then `remove_empty_dir` for
  the old folders). On the phone, a recorded path that is gone while a new local path has the record's BLAKE3 in the same
  scan is a `move_to()` of the same id (`object_trash` into `.trash/` included, FR-SYN-20 AC-9). Folders it needs on
  Drive are found by key in the map (the older of two, D-2718) or made with `create_folder()`. Drive-only files move by
  record only.
- **Order within a run**: Drive moves applied locally → downloads (D3, D7, D12) → conflict copies → uploads (D2, D5's
  update, D9, D11) → phone moves applied on Drive → `trash()` (D6) → local deletes (D8) → dropped records (D10). Within a
  step, paths in key order. A Drive title rename from the Mac (OC-4 D4: a new id at the new name, the old id trashed) thus
  downloads the new file before it deletes the old one, so an open note follows by `id` (AND-3 FR-SYN-03 AC-43).
- **Never**: the engine never changes a note's text, frontmatter, links or `modified`, starts no job (D-2007), and
  writes the vault only through `Vault` (FR-SYN-06 AC-60, AR-04 AC-6).

### 5.7 Conflict rows (RA25; D-2714…D-2716, D-2731)

```rust
pub enum ConflictKind { Both, DeletedElsewhere, DeletedHere, Settings }
pub struct SyncConflict { pub kind: ConflictKind, pub path: String, pub copy: Option<String>, pub found_at: String }
pub enum Keep { Row /* D7, D9: `Keep` */, File /* Settings: keep the file in place */, Copy /* Settings: keep the copy */ }
```

- A row is added by D5, D14, D16 (`Both`, `copy` = the copy), D9 (`DeletedElsewhere`), D7 (`DeletedHere`), a D5 under
  `.tegg/` (`Settings`, `copy` = `.tegg/conflicts/<stamp>/…`) and §5.9's duplicate (`Both`). Rows live in
  `conflicts.json` (§6.1) and survive restarts, whatever the files' `id`s or similarity (FR-SYN-04 AC-17).
- A `Both` row is dropped when either of its two files is no longer at its path (resolved by AND-3's actions: `Keep this
  version` moves the other to `.trash/`). A `DeletedElsewhere`/`DeletedHere` row is dropped by `Keep::Row` or when its
  file is gone. A `Settings` row is dropped by `Keep::File` or `Keep::Copy`.
- `keep(vault, copy, Keep::Copy)`: writes the copy's bytes into the original with `Vault::write(original, bytes,
  Some(&original's version))`, then moves the copy into `.trash/` (`Vault::trash_checked`), then removes empty stamp
  folders. `Keep::File` only moves the copy into `.trash/` (**CP-12**: the copy file, not its whole stamp folder).
- A file changed meanwhile refuses with `VaultError::Conflict` (FR-SYN-04 AC-18 last bullet).

### 5.8 First run, revisions, rebuild

- **First run** (`Engine::first_run(root, dirs)`; FR-VLT-01 AC-31): creates `root` with `tegg_vault::create_local_dir`
  only when missing; walks Drive (§5.3); downloads `.tegg/vault.yml` first through `stage_new_on` / `commit_new_on` on a
  `LocalFs` of `root`; opens `Vault::open_on(root, SyncedFs, dirs)` (§7.1); then downloads every Full file (D12, D16) and
  records every other file. Each finished download is journalled, so a killed first run resumes without downloading
  finished files again. `pairing.first_run_done` becomes true when every Full file is down; only then may any run write
  to Drive. The half-made folder is never read as deleted on the phone (no record, so D17).
- **Revisions check** (D-2720, OC-4 item 8; **CP-9**): after each `update()`, `revisions(id)`. Let `ours` be the last
  revision whose checksum equals the uploaded MD5, and `base` the last revision before it whose checksum equals the
  record's checksum (when none, every revision modified after the record's `remote_modified`). Each revision strictly
  between `base` and `ours` whose checksum is neither is downloaded with `download_revision` into a conflict copy
  (§5.6), uploaded with `create()`, and listed (`Both`) (FR-SYN-20 AC-10). The rest of the window is accepted (D-84).
- **Rebuild** (FR-SYN-20 AC-7, FR-STO-07 AC-18): a missing, truncated or unknown-schema `state.json` is "lost": the next
  run is a no-cursor run with no records; local files are read to hash them; D16 and D17 apply; nothing is deleted or
  trashed; Drive-only OnDemand files get records from the walk and are never uploaded. The pairing (`pairing.json`) is a
  separate file and is not lost with it (**CP-8**).

### 5.9 Names (FR-FMT-12, D-2718)

- `rules::key(path)` = `nfc(path).to_lowercase()`, per component (the vault's own `fold`).
- Drive names become local names by NFC only. Local names go to Drive as NFC. No request ever renames a Drive item to
  fix its form or case (FR-FMT-12 AC-20). A record keeps Drive's spelling (`remote_name`) beside the local path.
- **Groups.** Drive entries of one folder with equal keys (NFC/NFD forms, letter case, true duplicates) form a group.
  The member the record points to holds the path, else the oldest by `created`, ties by id. Each other member becomes a
  local copy `conflict_copy_path(path, stamp(member.created in tz), taken)` whose record points to that member: its
  `remote_name` stays Drive's name and its local path stays the copy's, so later runs neither copy it again nor take it
  for a move. A phone edit of the copy updates that member (FR-SYN-20 AC-5). A row `Both` is added once.
- Folders of one key in one parent are one folder: entries under both are read as under the older; new files go into
  the older; neither is renamed, merged or trashed.
- Local paths are NFC (AND-1's on-disk names: an NFD-named local file stays read-only, D-2512, and syncs by its NFC key).

### 5.10 Attachments on demand (D-2712, D-2713)

- `SyncedFs` (`overlay.rs`) wraps the vault's `LocalFs` and implements `VaultFs`. It reports each Drive-only file of the
  records (OnDemand or NeverDownloaded, not on disk) as a file in `list` and `list_dir`, with `stat` = `(0, size)` and
  `is_placeholder` = true. For such a path `read` fails with `NotFound` and `version` is `None`, so nothing reads it and
  no write can use it as a base. Every write method passes through. No stub file is ever written (FR-VLT-03 AC-6). The
  engine updates the overlay's set at the end of each run and after each fetch, and reports the paths to the core.
- The core already skips placeholders when it indexes (FR-VLT-03, D-112) and lists them as files, so links and embeds to
  them resolve and aren't on the Broken links list, also after an index rebuild (the list comes from the state).
- `fetch(vault, path, tap)`: refuses `FetchError::NotRemoteOnly`, `TooLarge` (size > 100 MB, 100,000,000 bytes, without `tap`), `Offline`;
  else a download with base absent (§5.6). Fetches go to the worker's queue (§10.5); a running run serves them between
  two of its own steps.
- With `allAttachments` on, a full run downloads every OnDemand file ≤ 100 MB after its other steps; turning it off
  starts no new download and keeps what is down. NeverDownloaded files are never fetched (RA20).
- A Drive change to a Drive-only file updates its record only (FR-VLT-03 AC-6).

### 5.11 Errors, retries, statuses (D-2722, D-2723, D-2730)

- `Busy`: the same call is repeated after 1, 2, 4, 8 and 16 s (`Clock::sleep`); after the sixth failure the run stops
  with `Retrying` (**CP-14**). What it already did stays done.
- `Offline`: no retry; the run stops at once with `Offline`. Saving goes on.
- `Full`: uploads, creates and folder creates stop for the rest of the run; downloads go on; the run ends `DriveFull`.
  The status stays `DriveFull` until an upload succeeds.
- `NotFound` for the vault folder (a `find`, `create` or `children` in it) or a vault-folder change with `trashed` or a
  removal: the run stops with `FolderGone`; nothing on the phone is deleted. `NotFound` for a file is "deleted on Drive".
- `NeedsSignIn`: the run stops with `NeedsSignIn`; nothing is deleted; the shell sends no request until a sign-in (§10.7).
- `CursorInvalid`: a no-cursor run (§5.3) in the same run; a new cursor is stored when it settles.
- Status precedence for the screens (RA24): `NeedsSignIn` > `FolderGone` > `DriveFull` > `SignedOut` > `Syncing` >
  `Retrying` > `Offline` > `Paused` > `UpToDate`.

### 5.12 When runs start (RA21; D-2724, D-2732)

```rust
pub enum Trigger { Opened, Foreground, Background { pending: bool }, Wrote, Manual, Tick }
pub enum Start { Full, UploadOnly }
impl Scheduler {
    pub fn new(auto: bool) -> Scheduler;
    pub fn set_auto(&mut self, on: bool);
    pub fn on(&mut self, t: Trigger, now_ms: u64) -> Option<Start>;   // start now, or queue (None)
    pub fn poll(&mut self, now_ms: u64) -> Option<Start>;             // the timers
    pub fn finished(&mut self, now_ms: u64) -> Option<Start>;         // the run ended: the queued one, if any
    pub fn next_wake(&self) -> Option<u64>;
}
```

- `Opened`, `Foreground`, `Manual`: a full run. `Wrote`: a full run 5,000 ms after the last `Wrote`. `Tick` (`poll`):
  a full run 300,000 ms after the last run ended, only while in the foreground. `Background { pending: true }`: an
  upload-only run; `pending: false`: none; timers stop until `Foreground`.
- With `auto` off only `Manual` starts a run.
- While a run is going, a trigger queues exactly one more run: `Full` if any queued trigger was full, else `UploadOnly`.
- Pure: time is `now_ms`, so L4s tests drive it with the fake clock.

### 5.13 Progress

`Progress { status: SyncStatus, remaining: usize, path: Option<String> }` is sent when a run starts (its planned transfer
count), after each transfer (`remaining` counts down) and when it ends. The shell turns it into `sync:status` (§10.3).

## 6. The sync state (FR-STO-07 AC-18; D-2030)

### 6.1 Files

Under `<files_dir>/sync/<vault key>/`, where `<vault key>` is `tegg_vault::vault_key(root)` (§7.1: the same 16 hex
digits as the vault's index folder). Written only with `write_local_file` (atomic) and `append_local_file`. Nothing of it
is in the vault or on Drive; `.tegg/` holds no sync file. AND-1's backup exclusion covers `files/` (FR-STO-07 AC-14).

| File | Holds |
| --- | --- |
| `pairing.json` | `{ "schema": 1, "root": "<vault root>", "name": "<vault name>", "accountId", "email", "folderId", "folderPath": "My Drive/…", "ancestors": [ids], "pairedAt", "firstRunDone": bool }` |
| `settings.json` | `{ "auto": true, "allAttachments": false }` (RA23's switches) |
| `state.json` | the snapshot: `{ "schema": 1, "cursor": "<token>" \| null, "folders": { "<id>": { "parent", "name" } }, "records": { "<local path>": Record }, "lastSynced": "<RFC 3339>" \| null }` |
| `journal.jsonl` | one line per applied step since the snapshot: `{ "op": "put" \| "drop", "path", "record"? }` |
| `conflicts.json` | `[{ "kind", "path", "copy", "foundAt" }]` (§5.7) |
| `skipped.json` | `[{ "name", "path", "kind" }]` (§5.2) |
| `status.json` | the last run's outcome, for the start (`Offline`, `DriveFull`, `NeedsSignIn`, …) |

`Record`: `{ "id", "parent", "remoteName", "checksum", "size", "remoteModified", "created", "hash" (BLAKE3 hex) | null,
"mtime" (ns) | null, "class": "full" | "onDemand" | "never" }`. `hash`/`mtime` are `null` while the file isn't on the
phone.

`StateStore::new(dir: &Path)` opens `files/sync/<vault key>/` (created on the first write). `Pairing` is
`{ root: PathBuf, name, account_id, email, folder_id: RemoteId, folder_path, ancestors: Vec<RemoteId>, paired_at,
first_run_done: bool }`, `pairing.json`'s fields in Rust (D-2762).

### 6.2 Writing

- After each applied step the engine appends one journal line (synced) before it reports the path or starts the next
  step. At the end of a settled run it writes `state.json` with the new cursor and empties the journal.
- `Engine::open` loads `state.json`, then replays the journal; a last line without its newline is ignored (that step's
  record is then rebuilt by D4/D13/D16 with zero transfers, FR-SYN-02 AC-19).

### 6.3 Lost state

`state.json` missing, not JSON, or `schema` ≠ `STATE_SCHEMA` (1): the records, the folder map and the cursor are lost
and the journal is discarded; `pairing.json`, `settings.json` and `conflicts.json` stay (FR-SYN-20 AC-7's three cases).
Deleting the whole folder unpairs the vault (**CP-8**).

## 7. Vault, core and index changes

### 7.1 `tegg-vault`

```rust
pub fn vault_key(root: &Path) -> String;     // the 16 hex digits local_dir_for uses
pub fn fold_name(name: &str) -> String;      // the existing private `fold`, exported (NFC + lowercase)
impl Vault {
    /// A vault at `root` whose files go through `fs` (the overlay, §5.10); remembered and keyed like `Vault::open`.
    pub fn open_on(root: &Path, fs: Box<dyn VaultFs>, dirs: &AppDirs) -> Result<Vault, OpenError>;
    /// D-2716: removes `path` only while it is still `base` (size + hash); `Conflict { disk }` otherwise, `NotFound`
    /// when absent. The sync engine's only delete.
    pub fn delete_checked(&self, path: &str, base: &FileVersion) -> Result<(), VaultError>;
    /// D-2721: renames `from` to `to` (no replace, keeps the inode) only while `from` is still `base`; creates `to`'s
    /// folders. `NameTaken`, `Conflict { disk }`, `Gone`.
    pub fn move_checked(&self, from: &str, to: &str, base: &FileVersion) -> Result<(), VaultError>;
    /// FR-SYN-02 AC-18: under the vault lock, the target still `base` (None: absent), then the staged temp file is
    /// renamed over it. On refusal the temp file is removed and `Conflict { disk }` / `NameTaken` returned.
    pub fn commit_staged(&self, staged: Staged, base: Option<&FileVersion>) -> Result<FileVersion, VaultError>;
}
pub trait VaultFs { … fn rename_over(&self, from: &str, to: &str) -> io::Result<()> { Err(Unsupported) } }   // LocalFs, MemFs implement it
/// AP-2228: removes a synced vault's folder. Refuses a path that isn't directly under `private_root` or holds no
/// `.tegg/vault.yml`.
pub fn remove_private_vault(root: &Path, private_root: &Path) -> io::Result<()>;
```

`Vault::trash` / `trash_checked` keep their behaviour. `discard_checked` stays for conversions.

### 7.2 `tegg-core`

`Core::open_on(root: &Path, fs: Arc<dyn VaultFs>, dirs: &AppDirs, opts: CoreOptions, extras: OpenExtras)`: as
`open_ext`, with the vault from `Vault::open_on`. The watcher is the overlay's inner `LocalFs`'s. Paths reported through
`DriveSync` enter as watcher events do (AR-04 AC-3); the engine's own writes match the index's next read, so they are
never "phone changes" (FR-SYN-06 AC-60).

### 7.3 `tegg-index` (FR-SYN-04 AC-17, D-2714)

`copy_bases` gains `^(.+?) \(conflict \d{4}-\d{2}-\d{2} \d{2}-\d{2}\)(?: \(\d+\))?$` on every platform: such a file with
≥ 90 % equal lines and no shared `id` is a possible copy. This is FR-SYN-04's change, not a sync hook (§20 reading on
AR-04 AC-5).

### 7.4 `.tegg/conflicts/` (FR-SYN-04 AC-19, D-2715)

Types load from `.tegg/types/*.yml`, queries from `.tegg/queries/*.yml`, pins from `.tegg/pinned.yml`, graph presets from
`.tegg/graph.yml`: none reads `.tegg/conflicts/`. The test asserts it on both platforms; if a loader walks recursively,
it gets an explicit skip.

## 8. The Drive adapter (`src/drive/`)

### 8.1 Requests

`DriveRemote::new(auth: Arc<DriveAuth>, transport: Arc<dyn Transport>)`. `API` = `https://www.googleapis.com/drive/v3`,
`UPLOAD` = `https://www.googleapis.com/upload/drive/v3`. `FIELDS` = `id,name,mimeType,md5Checksum,size,parents,trashed,
createdTime,modifiedTime` (the fields OC-4 read; item 9: every `.md` had `md5Checksum`). Every Drive request has
`Authorization: Bearer <access token>`. Query values are percent-encoded as `encodeURIComponent` does (a space is
`%20`); names inside `q` escape `\` and `'` with `\`. Query parameters are written in the table's order, so a
`StubTransport` route's prefix, query included, matches (D-2769).

| `Remote` call | Request |
| --- | --- |
| `account` | `GET API/about?fields=user(emailAddress,permissionId)` |
| `root` | `GET API/files/root?fields=id` |
| `get` | `GET API/files/{id}?fields=FIELDS` |
| `children` | `GET API/files?q='{id}' in parents and trashed=false&fields=nextPageToken,files(FIELDS)&pageSize=1000&spaces=drive[&pageToken=…]`, every page |
| `folders` | as `children`, with `and mimeType='application/vnd.google-apps.folder'` in `q` |
| `find` | `GET API/files?q='{id}' in parents and name='{name}' and trashed=false&fields=files(FIELDS)&spaces=drive` |
| `start_cursor` | `GET API/changes/startPageToken` |
| `changes` | `GET API/changes?pageToken={cursor}&spaces=drive&includeRemoved=true&pageSize=1000&fields=nextPageToken,newStartPageToken,changes(removed,fileId,file(FIELDS))` |
| `download` | `GET API/files/{id}?alt=media`, streamed (`send_to`) |
| `create` ≤ 5 MiB | `POST UPLOAD/files?uploadType=multipart&fields=FIELDS`, `Content-Type: multipart/related; boundary=<b>`: part 1 `application/json; charset=UTF-8` `{"name":…,"parents":[…]}`, part 2 the bytes with §8.3's type |
| `create` > 5 MiB | `POST UPLOAD/files?uploadType=resumable&fields=FIELDS` with the JSON and `X-Upload-Content-Length`; then `PUT <Location>` in 8 MiB chunks with `Content-Range`; `308` continues from its `Range` (CP-10) |
| `update` ≤ 5 MiB | `PATCH UPLOAD/files/{id}?uploadType=media&fields=FIELDS`, the bytes as the body |
| `update` > 5 MiB | `PATCH UPLOAD/files/{id}?uploadType=resumable&fields=FIELDS`, then chunks as above |
| `create_folder` | `POST API/files?fields=FIELDS`, `{"name":…,"mimeType":"application/vnd.google-apps.folder","parents":[…]}` |
| `move_to` | `PATCH API/files/{id}?fields=FIELDS[&addParents={to}&removeParents={from}]`, `{"name":…}` (parents only when they differ) |
| `trash` | `PATCH API/files/{id}?fields=FIELDS`, `{"trashed":true}` |
| `revisions` | `GET API/files/{id}/revisions?fields=nextPageToken,revisions(id,modifiedTime,md5Checksum,size)&pageSize=1000`, every page |
| `download_revision` | `GET API/files/{id}/revisions/{rev}?alt=media`, streamed |

The multipart boundary is `tegg-` plus 24 hex digits of BLAKE3 over the bytes and a counter; the adapter checks it isn't
in the body. A `Location` that `allowed_url` refuses is `Other`. No request uses `files.delete`, `files.emptyTrash`,
`supportsAllDrives`, `corpora=allDrives` or `alt=media` on a Google-type file.

### 8.2 Parsing

- `mimeType` `application/vnd.google-apps.folder` → `Folder`; `…document` → `Unsyncable(Doc)`; `…spreadsheet` → `Sheet`;
  `…presentation` → `Slides`; `…form` → `Form`; `…drawing` → `Drawing`; `…shortcut` → `Shortcut`; any other
  `application/vnd.google-apps.*` → `GoogleOther`; everything else `File`.
- `size` from the string `size`; `checksum` from `md5Checksum`; `parent` = `parents[0]`. A `File` without
  `md5Checksum` is compared by downloading it (never assumed equal).
- A change with `removed: true` or without `file` → `Change { entry: None }`.

### 8.3 Content types

`.md` → `text/markdown`; `.yml` → `application/x-yaml`; anything else `application/octet-stream`. The body is the bytes as
they are: no line-end, BOM or Unicode change (FR-FMT-07 AC-42); `uploadType=media` and the multipart part carry no
charset conversion.

### 8.4 Errors (D-2722, D-2723)

| Response | `RemoteError` |
| --- | --- |
| transport `Offline` / `Timeout` | `Offline` |
| transport `Refused` | `Other` |
| 401 | the access token is refreshed once and the request repeated; a second 401 → `NeedsSignIn` |
| token endpoint 400 `{"error":"invalid_grant"}` | `NeedsSignIn` |
| 403 with `error.errors[0].reason` `rateLimitExceeded` or `userRateLimitExceeded` | `Busy` |
| 403 `storageQuotaExceeded` | `Full` |
| 403 other | `Denied(reason)` |
| 404 | `NotFound` |
| any other 4xx on a `changes` request | `CursorInvalid` (the fixture: 400 with `location: "pageToken"`, CP-11) |
| 429, 500, 502, 503, 504 | `Busy` |
| 3xx, other | `Other` |

The adapter never sleeps; retries are the engine's (§5.11).

### 8.5 Sign-in and tokens (D-2701…D-2703, OC-4 items 1…3)

```rust
pub trait TokenStore: Send + Sync {          // the Android shell: §11.2; tests: an in-memory one
    fn get(&self) -> Option<String>;          // the refresh token
    fn put(&self, refresh: &str) -> std::io::Result<()>;
    fn clear(&self) -> std::io::Result<()>;
}
pub struct DriveAuth { … }
impl DriveAuth {
    pub fn new(client_id: String, redirect: String, transport: Arc<dyn Transport>, store: Arc<dyn TokenStore>, clock: Arc<dyn Clock>) -> DriveAuth;
    pub fn sign_in_url(&self, verifier: &str, state: &str) -> String;
    pub fn exchange(&self, redirect_url: &str, verifier: &str, state: &str) -> Result<(), RemoteError>;
    pub fn access(&self, force_refresh: bool) -> Result<String, RemoteError>;
    pub fn signed_in(&self) -> bool;
    pub fn sign_out(&self) -> Result<(), RemoteError>;    // one revoke request, then clear (also when offline)
}
pub fn pkce_challenge(verifier: &str) -> String;           // base64url(SHA-256), no padding
```

- `sign_in_url`: `https://accounts.google.com/o/oauth2/v2/auth?client_id=…&redirect_uri=<redirect>&response_type=code&
  scope=https://www.googleapis.com/auth/drive&code_challenge=…&code_challenge_method=S256&access_type=offline&
  prompt=consent&state=…`. It opens in the system browser (§11.1), never through the transport. `redirect` is
  `<application id>:/oauth2redirect` (OC-4: `app.tegg.preview:/oauth2redirect`).
- `exchange`: refuses a redirect whose `state` differs or that holds `error=`; then `POST
  https://oauth2.googleapis.com/token` with the form `client_id`, `code`, `code_verifier`, `grant_type=authorization_code`,
  `redirect_uri` (no client secret: an Android client, D-2701). Keeps `refresh_token` in the store and the access token
  with its `expires_in` (OC-4: 3599 s) in memory only.
- `access`: the cached token while it has ≥ 60 s left; else `POST …/token` with `client_id`, `grant_type=refresh_token`,
  `refresh_token`. `invalid_grant` → `NeedsSignIn` (OC-4: 7 days in Testing, `refresh_token_expires_in` 604799).
- `sign_out`: `POST https://oauth2.googleapis.com/revoke` with the form `token=<refresh>` (in the body, not the URL),
  then `store.clear()`. A failed revoke still clears.
- Nothing here formats a token into an error, a `Debug` output or a log line.

## 9. The fakes (feature `fakes`; D-2706)

### 9.1 `MemRemote` (L4s)

In memory, with Drive's semantics: ids, one parent, names that repeat, NFD names, `checksum` (MD5) and `size`,
`created`/`modified` from the clock, revisions per update (each with its checksum), `trashed`, a change list with
cursors (a cursor is a sequence number; `changes()` pages 100 changes), an account `test@example.invalid`.

```rust
impl MemRemote {
    pub fn new(clock: Arc<FakeClock>) -> Arc<MemRemote>;
    pub fn my_drive(&self) -> RemoteId;
    // Drive changed by "another client" (each makes the change-list entries Drive would)
    pub fn mkdir(&self, parent: &RemoteId, name: &str) -> RemoteId;
    pub fn put(&self, parent: &RemoteId, name: &str, bytes: &[u8]) -> RemoteId;          // a new file, even if the name exists
    pub fn put_path(&self, folder: &RemoteId, path: &str, bytes: &[u8]) -> RemoteId;      // makes missing folders
    pub fn seed_from(&self, folder: &RemoteId, dir: &Path);                               // a fixture folder, byte-exact
    pub fn edit(&self, id: &RemoteId, bytes: &[u8]);                                       // update in place, a new revision
    pub fn touch_meta(&self, id: &RemoteId);                                               // modified, a same-checksum revision
    pub fn trash(&self, id: &RemoteId);  pub fn untrash(&self, id: &RemoteId);  pub fn remove(&self, id: &RemoteId);
    pub fn mv(&self, id: &RemoteId, parent: &RemoteId, name: &str);
    pub fn put_unsyncable(&self, parent: &RemoteId, name: &str, kind: SkippedKind, target: Option<&RemoteId>) -> RemoteId;
    // reading
    pub fn id_at(&self, folder: &RemoteId, path: &str) -> Option<RemoteId>;                // oldest non-trashed match
    pub fn ids_at(&self, folder: &RemoteId, path: &str) -> Vec<RemoteId>;
    pub fn entry(&self, id: &RemoteId) -> RemoteEntry;
    pub fn bytes(&self, id: &RemoteId) -> Vec<u8>;
    pub fn revision_bytes(&self, id: &RemoteId) -> Vec<Vec<u8>>;                           // oldest first
    pub fn tree(&self, folder: &RemoteId) -> BTreeMap<String, Vec<Vec<u8>>>;               // non-trashed files by NFC path
    pub fn trashed_bytes(&self) -> Vec<Vec<u8>>;
    // the request log and faults
    pub fn log(&self) -> Vec<(RemoteOp, Option<RemoteId>, Option<String>)>;               // op, id, name or path
    pub fn clear_log(&self);
    pub fn calls(&self) -> usize;
    pub fn fail_call(&self, k: usize, e: RemoteError);          // the k-th call from now (1-based) fails
    pub fn fail_from(&self, k: usize, e: RemoteError);          // call k and every call after it fail
    pub fn heal(&self);                                         // ends fail_from and fail_op (D-2762)
    pub fn fail_op(&self, op: RemoteOp, times: usize, e: RemoteError);
    pub fn on_call(&self, k: usize, f: Box<dyn FnOnce() + Send>);   // runs before call k is served (FR-SYN-20 AC-10)
    pub fn offline(&self, on: bool);  pub fn full(&self, on: bool);  pub fn revoked(&self, on: bool);
}
```

A create that fails "after Drive made the file" is `fail_call` with `on_call` making the file: the fake makes the file,
then returns the error (FR-SYN-20 AC-6, FR-SYN-02 AC-19).

### 9.2 `StubTransport` (L1d)

```rust
impl StubTransport {
    pub fn new() -> Arc<StubTransport>;
    pub fn on(&self, method: Method, url_prefix: &str, reply: Reply);   // replies queue per route; the last repeats
    pub fn fixture(name: &str) -> Reply;                                // tests/fixtures/sync/drive/<name>.json
    pub fn requests(&self) -> Vec<HttpRequest>;
}
pub struct Reply { pub status: u16, pub headers: Vec<(String, String)>, pub body: Vec<u8> }
```

It calls `allowed_url` first (so a refused URL is visible as `Refused`), matches the longest route prefix (query
included), and answers 599 with `{"stub":"no route"}` for an unmatched request (a test failure). It never opens a
socket.

### 9.3 `DirRemote` (LA, the test APK)

A folder in the app's private storage, so tests change "Drive" with `run-as` (D-2706). `DirRemote::open(dir: &Path)`:

| Path in `<dir>` | Holds |
| --- | --- |
| `drive/` | My Drive: real folders and files. Tests change them (`cp` over a file is an update in place, `mv` a move, a new file a create) |
| `trash/<id>` | files trashed by Tegg or by a test (`mv` into `trash/` is "trashed on Drive") |
| `meta.json` | inode → `{ id, created }`; ids are `d<inode>` (a rename keeps the id, as Drive's moves do) |
| `revisions/<id>/<n>` | earlier bytes of updated files |
| `snap/<n>.json` | the tree as of cursor `n`; `changes()` diffs the tree against it |
| `ctl.json` | test control: `{ "offline": bool, "full": bool, "revoked": bool, "folderGone": bool, "fail": [{ "op", "status", "times" }], "holdDownload": "<path>" \| null }` |
| `requests.jsonl` | one line per call: `{ "op", "id", "path", "bytes", "ms" }` (no token); `op` is `RemoteOp`'s name in camelCase (`account`, `children`, `changes`, `download`, `create`, `update`, `createFolder`, `move`, `trash`, …); the writes are `create`, `update`, `createFolder`, `move`, `trash` (D-2774) |

File I/O goes through `tegg_vault::LocalFs` and the local-file functions (§2.1). The account is `test@example.invalid`.
Its sign-in is instant and stores the fixture's fake refresh token `1//TEST-REFRESH` through the real token store
(§11.2), so NFR-SEC-01 AC-8 runs on the device.

### 9.4 `FakeClock` and hooks

`FakeClock::new("2026-10-14T12:00:00+02:00")`, `now()`, `advance(Duration)`, `sleeps() -> Vec<Duration>`; `sleep`
advances at once. `Clock` is `{ fn now(&self) -> DateTime<FixedOffset>; fn sleep(&self, d: Duration); }`.

```rust
pub enum HookPoint<'a> { Planned, AfterTempWritten(&'a str), BeforeCommit(&'a str), AfterRename(&'a str),
                         AfterUploadRead(&'a str), BeforeUpdate(&'a str), AfterRemoteCreate(&'a str),
                         BeforeRecordSaved(&'a str), BeforeLocalDelete(&'a str) }
pub struct Crash;
pub trait Hooks: Send + Sync { fn at(&self, p: HookPoint<'_>) -> Result<(), Crash>; }
```

`Err(Crash)` stops the run at once with `RunOutcome::Crashed`: nothing more is written, the snapshot isn't saved, and
the test drops the `Engine` and opens a new one on the same `state_dir` (a simulated kill). A hook may also act (an
autosave through `Vault::write`, a `MemRemote::edit`) and return `Ok`.

## 10. The Android shell (Rust)

### 10.1 Commands (RA26; AR-03 AC-9's lists)

Android-only, `Result<T, IpcError>`, camelCase DTOs. `ANDROID_ONLY` and `ANDROID` gain them in this order; none is on
the desktop.

| Command | Arguments | Returns, does |
| --- | --- | --- |
| `sync_state` | — | `SyncStateDto` (§10.2) for the open vault |
| `sync_now` | — | `()`; RA21's `Sync now` (`Trigger::Manual`); refused `NotSignedIn` when signed out; offline it returns `()` and the run ends `Offline`, which the page reads from `sync_state` and `sync:status` (D-2781) |
| `sync_signal` | `{ signal: 'flushed' \| 'hidden' \| 'visible' \| 'wrote', runId?: number }` | `()`; the page's part of RA21 and the flush (§10.5; **CP-15**) |
| `sync_sign_in` | — | `{ email }` after the browser comes back (§11.1); `Cancelled`, `Offline` |
| `sync_folders` | `{ parent?: string }` | `SyncFoldersDto` (My Drive when no parent) |
| `sync_preview` | `{ folderId }` | `{ name, files }`: the sanitised name with ` (2)` when taken, and the Full file count (**CP-15**) |
| `sync_pair` | `{ folderId, name }` | `VaultInfo` once the vault opens; starts the first run (§10.4). A shared-storage vault is named by its path, which holds `/`: `Unsupported`, no request (D-2776) |
| `sync_settings_set` | `{ auto?: boolean, allAttachments?: boolean }` | `()` |
| `sync_sign_out` | — | `()`; §10.7 |
| `sync_fetch` | `{ path, tap: boolean }` | `()` when queued; `TooLarge`, `NotRemoteOnly`, `Offline` |
| `sync_remove_vault` | — | `()`; §10.8; `NotSynced { count }` |
| `sync_conflict_keep` | `{ path, version?: 'file' \| 'copy' }` | `()`; `Keep::Row` without `version`, `Keep::File` / `Keep::Copy` with it (§5.7) |

New `IpcError` kinds (Android only): `NotSignedIn`, `Cancelled`, `Offline`, `FolderGone`, `NotPaired`, `AlreadyPaired`,
`TooLarge`, `NotRemoteOnly`, `NotSynced` (its `message` is the count). `sync_pair`'s refusals: `Unsupported` when `name`
holds `/` or the call names a shared-storage vault, `AlreadyPaired` when `<private>/<name>` is paired, `NameTaken` for
any other existing folder, `NotATeggVault` when the folder holds no `.tegg/vault.yml` (D-2035). A refusal sends no
request beyond the ones that found it out.

`app/ui/test/phone-writes.ts`'s `READ_COMMANDS` gains `sync_state`, `sync_folders`, `sync_preview`, `sync_signal`,
`sync_settings_set` (machine-local only), `sync_sign_in`, `sync_sign_out`.

### 10.2 DTOs

```ts
type SyncStatus = 'upToDate' | 'syncing' | 'offline' | 'retrying' | 'paused' | 'needsSignIn' | 'folderGone' | 'driveFull' | 'signedOut';
type SyncStateDto = {
  route: 'builtIn' | 'shared';        // 'shared': the open vault is in shared storage (FR-SYN-21 AC-1); the rest is empty
  status: SyncStatus; remaining: number;
  lastSynced: string | null;          // RFC 3339 with offset
  files: number; notDownloaded: number; skipped: number; pending: number;
  account: string | null; folderPath: string | null;
  auto: boolean; allAttachments: boolean;
  conflicts: SyncConflictDto[]; skippedItems: SkippedItemDto[]; remoteOnly: RemoteFileDto[];
};
type SyncConflictDto = { kind: 'both' | 'deletedElsewhere' | 'deletedHere' | 'settings'; path: string; copy: string | null; foundAt: string };
type SkippedItemDto = { name: string; path: string; kind: 'doc' | 'sheet' | 'slides' | 'form' | 'drawing' | 'shortcut' | 'googleOther' | 'name' };
type RemoteFileDto = { path: string; size: number };
type DriveFolderDto = { id: string; name: string; isVault: boolean };
type SyncFoldersDto = { path: string; parentId: string | null; folders: DriveFolderDto[] };
```

`RecentVaultDto` gains `synced: boolean` (always `false` on the desktop). `isVault`: the folder holds a `.tegg` folder
holding `vault.yml` (one `folders` call per listing, then one `find` per `.tegg` found).

### 10.3 Events

- `sync:status` `{ status, remaining }` on every change (Progress, §5.13). The page reads `sync_state` again on it when
  the status or a count it shows may have changed.
- `sync:flush` `{ runId }` before each run except `hidden`'s (§10.5).
- `sync:fetched` `{ path }` after a fetch or an `allAttachments` download (the placeholder swaps to the image).
- `sync:conflict` `{ path, copy, kind }` when a run adds a row; the open note shows the banner when `path` is open
  (FR-SYN-03 AC-47).
- Downloads, moves and deletes reach the page as the core's usual file events (through `DriveSync`), so AND-3's reload
  and follow-by-`id` work unchanged (FR-SYN-20 AC-4, AC-9).

### 10.4 Private vaults, pairing, the start (D-2708, D-2709, D-2732; FR-VLT-01 AC-30…AC-32)

- Synced vaults live in `<files_dir>/synced/<name>/` (**CP-2**; the ACs say `files/vaults/<name>/`, where the index
  folders already live).
- `sync_pair`: resolves `name` as above, writes `pairing.json` (`firstRunDone: false`), then runs `Engine::first_run` on
  the worker, sending `sync:status` while it goes. When it settles it opens the vault (`Core::open_on` with `SyncedFs`
  and `DriveSync`, bulk jobs off, D-2025), sets the start state to `open`, and returns `VaultInfo`. Nothing is created
  before `sync_pair` (Back before `Sync` creates nothing).
- **The start** (AND-1 §5.2): a remembered vault under `<files_dir>/synced/` with a pairing opens without the access
  check and the permission screen (FR-VLT-01 AC-32). A pairing with `firstRunDone: false` shows `opening` and resumes the
  first run. Typing a private path into `Folder path` stays refused (D-2015).
- `Recent vaults` marks synced vaults (`synced: true`, the `Google Drive` mark).
- One vault is open, and only it syncs (D-2732). Each vault has its own `files/sync/<key>/`.
- The synced vault's runs never read or write shared storage (FR-SYN-21 AC-2).

### 10.5 The worker and triggers (RA21)

One thread per open synced vault owns the `Scheduler` and the `Engine`. Inputs: `Opened` when its core opens;
`Foreground`/`Background` from `sync_signal visible|hidden`; `Wrote` after every command that android-phone §2.3
classifies as a vault write (and from `sync_signal wrote`); `Manual` from `sync_now`; `Tick` from its own timer; fetches
from `sync_fetch`. Before a run (not `hidden`'s), it emits `sync:flush { runId }` and waits up to 1,000 ms for
`sync_signal { signal: 'flushed', runId }`; then it runs. On `hidden` the page flushes first (AND-1 §9.4) and then
sends `sync_signal hidden`, so the upload-only run sees the flushed text. `Background.pending` is `Engine::pending() > 0`.
The worker sends no request while the status is `NeedsSignIn`, `SignedOut` or `FolderGone`, except after a new sign-in.
Nothing starts while the app is in the background or closed: no WorkManager, no alarm, no boot receiver (FR-SYN-20 AC-13). A run that is going holds the sync service of §24.1 until it ends (D-2812).

### 10.6 The transport (D-2705, NFR-SEC-01 AC-7)

`ReqwestTransport` (`app/src-tauri/src/transport.rs`, `#[cfg(target_os = "android")]`): Tauri's own `reqwest` (the same
crate version), one client with `redirect(Policy::none())`, connect timeout 8 s, read timeout 30 s, no proxy, no
cookies; `allowed_url` before building the request; `block_on` on Tauri's async runtime from the worker thread. It is the
only HTTP code in the Android build. TLS: Tauri's `reqwest` on Android has only the `json` and `stream` features (no TLS
backend, checked with `cargo tree -e features -i reqwest --target aarch64-linux-android`); **CP-1** chooses one.

### 10.7 Sign-in, sign-out, token expiry (D-2702, D-2703, D-2723)

- `sync_sign_in`: random 32-byte verifier and 16-byte state (base64url), `sign_in_url`, the plugin's `signIn(url)`
  (§11.1), then `exchange`, then `account()` (the email, and `accountId` stored in `account.json` beside the token).
  The page never sees the URL with the code.
- Before any sign-in the status is `NeedsSignIn` and the worker sends zero requests; after `sync_sign_out` it is
  `SignedOut` (D-2772).
- `sync_sign_out` (FR-SET-01 AC-16): `DriveAuth::sign_out` (one revoke), `tokenDrop` (file and Keystore key), status
  `SignedOut` for every pairing; the vault and the sync state stay. Signing in again with the same account resumes with
  only the pending changes; another account finds no folder (`FolderGone`).
- `NeedsSignIn` keeps the pairing and the state; the next successful sign-in starts a full run.
- Before any sign-in, and after a sign-out, the app sends zero requests (NFR-SEC-01 AC-7).

### 10.8 `Remove from this phone` (D-2728)

`sync_remove_vault`: `count` = `Engine::pending()` + the open conflict rows; when > 0 it refuses `NotSynced` and removes
nothing. Else: closes the core, `remove_private_vault`, `remove_local_path` on the index folder and on
`files/sync/<key>/`, drops the vault's recovery copies and its `Recent vaults` entry, sets the start state `none` (the
chooser). It sends no request.

### 10.9 `TEGG_TEST_REMOTE` (D-2706, AR-08 AC-9)

Under `#[cfg(all(mobile, not(feature = "preview")))]`: when `test-env.json` has `TEGG_TEST_REMOTE` (a path inside
`files_dir`), the shell uses `DirRemote::open(path)` as the `Remote` and DirRemote's instant sign-in, which
stores the fake refresh token through the real token store (§9.3, §11.2). Without it, or on a release build, the Drive adapter is used
(and the test APK, with no client ID, refuses `sync_sign_in` with `Unsupported`). The string `TEGG_TEST_REMOTE` exists
only in that cfg.

### 10.10 Perf marks (NFR-PERF-08 AC-3; D-2727)

Timed lines in `TEGG_PERF_LOG` (written on every occurrence): `sync-run` `{ ms, trigger, transfers }` (a run's start to
its end); `sync-uploaded` `{ ms, path }` (a write signal for a path to its upload done); `sync-paired` `{ ms }`
(`sync_pair` to the vault open). The CPU bound is read by the test from `/proc/<pid>/stat`. No mark holds a token.

## 11. The plugin (Kotlin, `TeggStoragePlugin`)

### 11.1 `signIn(url)` (D-2702, OC-4 item 1)

Opens `url` in a Custom Tab (`androidx.browser`, **CP-4**) and keeps the invoke pending. `MainActivity` (singleTask)
gets the redirect as a new intent through the manifest filter `VIEW`, `DEFAULT`, `BROWSABLE`, `<data
android:scheme="${applicationId}" />`; the plugin's `onNewIntent` resolves the pending invoke with `{ redirect: <uri> }`
when the URI's path is `/oauth2redirect`. When the activity resumes without one for 1,500 ms, it resolves `{ cancelled:
true }`. The WebView never loads a Google page. If Google ever refuses the custom scheme (OC-4 found the box "not
recommended for Android clients", §18), D-2702's fallback is Play services' Authorization API.

### 11.2 The token store (D-2703)

`tokenPut { value }`, `tokenGet` → `{ value: string | null }`, `tokenDrop`. An AES-256-GCM key `app.tegg.sync.token`
in the `AndroidKeyStore` (non-exportable, no user authentication); the file `files/sync/token.bin` holds a 12-byte IV
and the ciphertext. A missing or unusable key makes `tokenGet` answer `null` (then `NeedsSignIn`). `tokenDrop` deletes
the file and the key. The plugin logs no argument or result of these three commands; the build checks that Tauri's
plugin bridge doesn't log invoke payloads in a release build (NFR-SEC-01 AC-8).

### 11.3 Manifest and Gradle (D-2704)

- The main manifest keeps `INTERNET` with `tools:node="remove"`; a release-only overlay adds it when the Gradle property
  `tegg.internet=true` is set (**CP-6**). `release-plan.mjs`'s `build-apk` and `android-test.mjs --release` pass it; the
  test APK never does.
- No `ACCESS_NETWORK_STATE`, `ACCESS_WIFI_STATE`, `CHANGE_NETWORK_STATE`, `GET_ACCOUNTS` or location permission; no
  `service`, `receiver` or WorkManager (NFR-SEC-01 AC-6, FR-SYN-20 AC-13).
- `androidx.browser` (if CP-4 is accepted) declares no permission or service.

## 12. UI (Android only)

### 12.1 Pure functions (`app/ui/src/phone/sync.ts`, L1)

- `statusView(s: SyncStateDto): { title: string; text: string | null; line: string | null; action: 'signIn' | null }`:
  RA24's card title, its extra text (`sync.offlineText`, `sync.fullText`), the status line's text or `null` (only
  `needsSignIn`, `folderGone`, `driveFull`, `deletionsHeld`; D-3593), and the card's button.
- `filesMoving(s: Pick<SyncStateDto, 'route' | 'status' | 'remaining'> | null): boolean` (D-3592): the built-in route,
  `syncing` and `remaining > 0`; §12.5's `Syncing` shows exactly then.
- `phoneConflictRows(index: Conflict[], sync: SyncConflictDto[]): ConflictRow[]` (a row is identified by its paths,
  which the tests compare; D-2762): the engine's rows first, in `foundAt`
  order; then the index's pairs, without any whose files are all in one engine row (a conflict copy keeps the `id`, so
  the index also sees it as `duplicateId`). The drawer's count and the app bar's `{count} notes need a choice` use this
  list (FR-SYN-04 AC-17).
- `attachmentLabel(name, size, offline): string`: `attachment.notDownloaded` or, offline, `attachment.offline`.
- `formatSize(bytes)`: `41 KB`, `3 MB`, `120 MB` (base 1,000, as the board).

### 12.2 Routes and the settings list

`settings/sync`, `settings/sync/skipped`, `sync/setup` join the phone's routes (AND-2 §7); `settings` lists `Sync`
(`goto.settings/sync`) after `Vault` (FR-SET-01 AC-15).

### 12.3 `settings/sync` (RA23, board Y1)

- `route: 'shared'`: only `sync.sharedVault`.
- Else, in order: the status card (icon, `statusView` title, `sync.last` · `sync.files`, `Sync now` `sync.now`);
  the lines `sync.notDownloaded`, `sync.skippedCount` (a button `sync.skipped`, to `settings/sync/skipped`),
  `sync.pending`, each only when not 0; `Google Drive` with the email and `Drive folder` with `folderPath`
  (`data-user-content`); the switches `sync.auto`, `sync.allAttachments` (`role="switch"`, `aria-checked`);
  `sync.explain`; `sync.privateNote`; `Sign out of Google` (`sync.signOut`, a confirmation with
  `sync.signOutConfirm`); `Remove from this phone` (`sync.remove`, `sync.removeConfirm` or `sync.removeRefused`).
- `settings/sync/skipped`: `h1` `sync.skippedCount`, one row per item: the name (user content) and its kind
  (`sync.kind.<kind>`).
- Nothing on these pages writes the vault.

### 12.4 `sync/setup` (FR-VLT-01 AC-30; D-2709)

Steps, each with a level-1 heading: `sync.signIn` (skipped when signed in), `sync.chooseFolder` (the folder list,
sorted by name per D-122; each row opens it; vault rows carry `sync.teggVault`; `Use this folder` `sync.useFolder`,
disabled off a vault, with `chooser.android.notAVault`'s text there), `sync.vaultName` (a field holding
`sync_preview`'s name; `sync.firstRun` with its `files`; `Sync` `sync.start`), then `Opening <name>…` with
`Syncing {count} files…` until `sync_pair` returns. The chooser (AND-1 §9.3) and the permission screen gain `Sync a vault
from Google Drive` (`sync.setup`).

### 12.5 The status line and a note's `Syncing` (FR-UX-07 AC-19, AC-20, board Y3, D-2725, D-3592, D-3593)

`div[role="status"][aria-live="polite"][aria-label="Sync progress"]` directly below the app bar (below the indexing line
when both show), with `statusView(s).line`; `data-command="sync.open"` opens `settings/sync`. It never blocks input. No
icon in the app bar. It isn't rendered while files move (D-3593).

`SyncMark` (`app/ui/src/phone/SyncMark.tsx`, D-3592): `span.sync-mark[role="status"][aria-live="polite"]
[aria-label="Sync progress"][data-command="sync.open"][tabindex="0"]` with the `refresh` icon (16 px, `aria-hidden`) and
the text `sync.short` (`Syncing`), in the Note tab's title line (`[data-title-line]`, android-note-tabs RA32) beside
`.save-state`, on no other tab; rendered only on Android while `filesMoving(state)`. In a `.phone-type-row-review` line it
stands right after `.save-state`; in a Note tab line without `Review` right before it, so `Save state` keeps its place at the end.
The line's height doesn't change (hit area 48 × 48 px inside the 48 px line); the type chip gives way when the line is
full. A tap, Enter or Space runs `sync.open`. The icon turns, and stands still under `prefers-reduced-motion: reduce`.

### 12.6 The attachment placeholder (FR-ATT-01 AC-18, FR-VLT-03 AC-7)

For a media path in `remoteOnly`: `figure[aria-label="<name>, not downloaded"]` with `attachmentLabel` and a button
`Download` (`attachment.download:<n>`) or `Download ({size})` (`attachment.downloadSize`) above 100 MB, never wider than
the column. Rendering it for a path ≤ 100 MB calls `sync_fetch { path, tap: false }` once; a tap calls it with
`tap: true`. `sync:fetched` replaces it by the image without reloading the note. R77's broken-media placeholder never
shows for a `remoteOnly` path.

### 12.7 Conflicts and the banner (RA25, FR-SYN-03 AC-47, FR-SYN-04 AC-17, AC-18)

- `conflicts` uses `phoneConflictRows`; rows show RA25's second line. `Both` rows keep AND-3's actions (AND-3 §10.8).
  `DeletedElsewhere` and `DeletedHere` rows have `Keep` (`phone.conflict.keepFile:<n>` → `sync_conflict_keep { path }`)
  and `Move to trash` (`phone.conflict.trashFile:<n>` → `object_trash` with the file's version). `Settings` rows have
  `Compare` and `Keep this version` per version (→ `sync_conflict_keep { path: copy, version }`). The footer is
  `conflicts.footer`.
- On `sync:conflict` for the open note, AND-3's `MergeBanner` shows with `phone.conflict.syncText`, `Your version` the
  note and the other version the copy (AND-3 §10.6). `Keep mine` → `object_trash` on the copy; `Keep theirs` →
  `note_write` of the copy's text (base: the note's version), then `object_trash` on the copy; `Keep both` closes it.

### 12.8 Commands (FR-UX-03 AC-63)

Every control of §12.3…§12.7 carries a registered `data-command` from RA26 (`sync.now`, `sync.signIn`, `sync.signOut`,
`sync.auto`, `sync.allAttachments`, `sync.skipped`, `sync.remove`, `sync.open`, `sync.setup`, `sync.useFolder`,
`sync.start`, `attachment.download:<n>`, `phone.conflict.keepFile:<n>`, `phone.conflict.trashFile:<n>`) or AND-2's
`goto.*`. `__TEGG_TEST__.run(id)` has the tap's effect. Folder rows stay exempt as object-list rows.

### 12.9 Strings (RA27, NFR-OTH-02 AC-30)

RA27's keys with RA27's texts, plus: `sync.kind.doc` `Google Doc`, `sync.kind.sheet` `Google Sheet`, `sync.kind.slides`
`Google Slides`, `sync.kind.form` `Google Form`, `sync.kind.drawing` `Google Drawing`, `sync.kind.shortcut` `Shortcut`,
`sync.kind.googleOther` `Google Drive item`, `sync.kind.name` `Name not allowed on the phone`, `sync.mark` `Google Drive`
(the Recent vaults mark). `Opening <name>…` and `This folder isn't a Tegg vault.` reuse AND-1's keys. The `{count}`
messages use plural forms (D-133); English `one` forms: `Syncing 1 file…`, `1 file`, `1 attachment not downloaded`,
`1 item Tegg doesn't sync`, `1 change isn't on Google Drive yet` (and `1 change isn't on Google Drive yet. Sync first.`),
`1 note needs a choice` (D-2771).

## 13. Test hooks

### 13.1 On the device

- `test-env.json` gains `TEGG_TEST_REMOTE` (§10.9). `TEGG_NOW` fixes the engine's clock as for the rest.
- `TEGG_IPC_LOG` logs the sync commands like every other (no arguments).

### 13.2 L5p (`app/webkit/phone-sync.ts`)

The fake core (AND-2 §14.1) answers the sync commands from `SyncFake`: `startSyncPhone(page, { sync, …startPhone's
options })` (a wrapper over `startPhone`, D-2764) with `sync = syncFake({ route, status, account, folderPath, files, remoteOnly, conflicts, skipped, pending })`. Methods: `set(patch)`
(then emits `sync:status`), `emit(event, payload)`, `holdFetch(path)` / `releaseFetch(path)` (emits `sync:fetched`),
`calls()` (each sync command with its arguments), `run(start, plan)` (emits a run's `sync:status` sequence). The fake
counts `note_write` before a run when the page answers `sync:flush` (FR-SYN-03 AC-47).

### 13.3 LA (`app/e2e-android/helpers/drive.ts`)

Over `DirRemote` through `run-as`: `driveInit(fixtureDir, folder = 'Tegg/sync')`, `drivePut(path, bytes)`,
`driveMove(from, to)`, `driveTrash(path)`, `driveTree()`, `driveRequests()` (`requests.jsonl`), `driveCtl(patch)`,
`pairVault(name)` (drives `sync/setup`), `syncState()` (through CDP `ipc`), `waitSynced()` (status `upToDate` and an
idle worker).

## 14. Fixtures (D-50, D-62)

### 14.1 `tests/fixtures/vaults/sync/`

As the ACs list (an overlay on `shell/` + `new-empty/.tegg/`; ids `01JBAN4000000000000000S0nn`; LF, NFC, UTF-8 without
BOM; `created`/`modified` `2026-10-14T09:00:00+02:00`): `Pages/Výlet.md` (S001), `Pages/Rozpočet výletu.md` (S002),
`Pages/Bez id.md` (no frontmatter), `Images/Mapa.md` (S003), `_attachments/mapa.png` (600 × 400, 41 KB, made by
`trash-media/make-media.mjs`'s routine), `.trash/Pages/Stará.md` (S004), `.tegg/pinned.yml`, and `README.md`.

### 14.2 `tests/fixtures/sync/drive/`

Each file is a reply envelope `{ "status": 200, "headers": { … }, "body": <JSON> }`, or `"bodyText"` / `"bodyB64"`
for media. Ids are `TEST-<name>`; all names synthetic. After OC-4 (**CP-7** for AC-4's shapes):

| File | Shape |
| --- | --- |
| `about.json` | `user.emailAddress` `test@example.invalid`, `permissionId` `TEST-PERM` |
| `root.json`, `start-page-token.json` | `{ "id": "TEST-root" }`; `{ "startPageToken": "100" }` |
| `list-page-1.json`, `list-page-2.json` | the vault folder's children over two pages (`nextPageToken`) |
| `changes-a-update.json` | one Mac save: the same id, a new `md5Checksum` (OC-4 D1) |
| `changes-b-trash-and-new.json` | the old id `trashed: true` and a new id with the same name, one page |
| `changes-d-temp-1.json`, `changes-d-temp-2.json` | a `.Výlet.md.tegg-tmp` create, then its rename to `Výlet.md` with the old id trashed |
| `changes-e-title-rename.json` | OC-4 D4: a new id at the new name, `createdTime` 3 s before the old id's `trashed: true`; the backlink notes updated in place |
| `changes-move.json`, `changes-folder-rename.json` | OC-4 D3/D5: same id and md5, new parent; `Pages` renamed `Stránky` |
| `changes-drive-trash.json` | OC-4 D6: same id, `trashed: true`, same parent (never `removed`) |
| `children-unsyncable.json` | a Doc, a Sheet, a shortcut `Zkratka`, `a/b.md`, a 300-byte name |
| `children-same-name.json`, `children-nfd.json`, `children-case.json` | two `Zápis.md`; `Poznámka.md` in NFC and NFD; `Plán.md` and `plán.md` |
| `create.json`, `update.json`, `move.json`, `trash.json`, `folder-create.json` | upload and metadata replies |
| `resumable-start.json`, `resumable-308.json`, `resumable-done.json` | a > 5 MiB upload |
| `revisions.json`, `revisions-extra.json` | three revisions with md5; one unexpected revision between |
| `token-exchange.json`, `token-refresh.json` | `access_token` `ya29.TEST-ACCESS`, `refresh_token` `1//TEST-REFRESH`, `expires_in` 3599, `refresh_token_expires_in` 604799 |
| `error-401.json`, `error-403-rate.json`, `error-403-quota.json`, `error-404.json`, `error-429.json`, `error-500.json`, `error-invalid-page-token.json`, `error-invalid-grant.json`, `revoke.json` | the errors of §8.4 |
| `README.md` | what each file is for, and that the shapes follow OC-4 (2026-12-05/06) and Drive's published v3 shapes |

## 15. Builds and tools

### 15.1 Release (AR-08 AC-8; D-2701)

`release-plan.mjs` exports `oauthConfig(path, repo) → { clientId }`: reads `clientId=` from
`~/.config/tegg/google-oauth.properties` or `TEGG_GOOGLE_OAUTH`; throws naming the file when it is missing, has no
`clientId`, or lies inside the repository. The plan gains `check-oauth` before `build-app` (only with the APK). `build-apk`
gets `TEGG_GOOGLE_CLIENT_ID=<id>` in its environment and `-Ptegg.internet=true`; the shell reads it with
`env!("TEGG_GOOGLE_CLIENT_ID")` under `cfg(all(target_os = "android", feature = "preview"))`, so a release can't build
without it and the test APK holds none. `--no-apk` needs no client ID. `releasePlan({ …, oauth })` takes
`oauthConfig`'s result (D-2762).

### 15.2 Test APK

`npm run app:android-test` is unchanged apart from §11.3 (no `tegg.internet`). The LA run sets `TEGG_TEST_REMOTE` per
test in `test-env.json`.

### 15.3 `apk-check` (NFR-SEC-01 AC-6, FR-SYN-20 AC-13)

- `--expect release`: permissions exactly `MANAGE_EXTERNAL_STORAGE`, `INTERNET`, `FOREGROUND_SERVICE`,
  `FOREGROUND_SERVICE_DATA_SYNC`, `POST_NOTIFICATIONS` and `<package>.*`; `--expect test`: AND-1's list with the same
  three service permissions, no `INTERNET` (D-2812, §24.1). Both: none of `ACCESS_NETWORK_STATE`, `ACCESS_WIFI_STATE`,
  `CHANGE_NETWORK_STATE`, `GET_ACCOUNTS`, `ACCESS_FINE_LOCATION`, `ACCESS_COARSE_LOCATION`,
  `ACCESS_BACKGROUND_LOCATION`, `RECEIVE_BOOT_COMPLETED`, another `FOREGROUND_SERVICE_*`, `SCHEDULE_EXACT_ALARM`,
  `USE_EXACT_ALARM`, `WAKE_LOCK`; no `receiver` for `BOOT_COMPLETED`; exactly one `service` whose class starts
  `app.tegg.`: `app.tegg.android.SyncService` with `exported="false"` and `foregroundServiceType="dataSync"`; no class
  under `androidx/work/` in the dex files.
- `--expect release`: the client ID is in `libtegg_app_lib.so` (a `.apps.googleusercontent.com` string) and
  `TEGG_TEST_REMOTE` isn't; `--expect test`: the reverse (AR-08 AC-8, AC-9).
- Unit-tested on `ApkFacts` (`tools/qa/test/apk_check.ac.test.ts`).

### 15.4 L0 checks

- AR-08 AC-8: no tracked file contains a client ID or secret, `git grep -I -E
  '[0-9]+-[a-z0-9]{32}[.]apps[.]googleusercontent[.]com|GOCSPX-[A-Za-z0-9_-]{20,}'` (docs may name the suffixes, D-2767);
  in `app/test/release_plan_oauth.ac.test.ts` (D-2768), and a commit-level step `oauth-id-check` running the same grep.
- AR-04 AC-5 and AC-6, AR-03 AC-16: in `crates/tegg-sync/tests/ac_static.rs` (the forbidden words outside `src/drive/`,
  no `std::fs` / `std::net`, `cargo tree -p tegg-sync`).
- NFR-SEC-01 AC-7: `app/src-tauri/tests/ac_android_network.rs` runs `cargo tree --target aarch64-linux-android -e
  normal` and accepts `reqwest` only under `tauri` and `tegg-app`, plus CP-1's TLS crates; no other HTTP client.

### 15.5 `qa.config.json`

- `sync-test` (lane `cargo`, `push`, inputs `crates`, `Cargo.toml`, `Cargo.lock`, `tests/fixtures`):
  `node tools/qa/src/cargo-junit.ts --junit "$VERIFY_RESULTS/sync-ac.xml" --threads 2 $(ls crates/tegg-sync/tests/ac_*.rs) -- --skip nightly_`.
  `core-rust-test` gains `grep -v '^crates/tegg-sync/'`, as for jobs and import.
- `sync-nightly` (lane `cargo`, `nightly`): `QA_PROPERTY_SCALE=25` and the same files with `-- nightly_
  fr_syn_20_ac14_` (5,000 cases).
- `oauth-id-check` (lane `node`, `commit`).
- `app-android-e2e` and `-nightly` pick up `android_sync.ac.test.ts` and `nightly_android_sync.ac.test.ts` by name.

## 16. Test files

- **L4s / L1d** (`crates/tegg-sync/tests/`): `ac_engine.rs` (FR-SYN-20 AC-1…AC-13, AC-15, FR-SYN-02 AC-18, AC-19,
  FR-SYN-03 AC-46, AC-48, FR-SYN-04 AC-17…AC-19, FR-SYN-06 AC-60, FR-SYN-07 AC-4, FR-FMT-07 AC-42, FR-FMT-12 AC-20,
  FR-VLT-01 AC-31, FR-VLT-03 AC-6, FR-STO-07 AC-18, AR-04 AC-5, FR-SET-01 AC-16's engine part), `ac_drive.rs` (the L1d
  parts, NFR-SEC-01 AC-7's L1 and AC-8's L1d parts), `ac_engine_prop.rs` (FR-SYN-20 AC-14; **CP-24**), `ac_static.rs`
  (§15.4), `ac_sched.rs` (FR-SYN-20 AC-13's L4s part).
- **L4 on the desktop**: `crates/tegg-index/tests/ac_sync_copies.rs` (FR-SYN-04 AC-17's pattern),
  `crates/tegg-core/tests/ac_sync_settings_copy.rs` (FR-SYN-04 AC-19).
- **L5p** (`app/webkit/`, both phone projects): `phone_sync_settings.ac.test.ts` (FR-SET-01 AC-15, AC-16, FR-SYN-21
  AC-1, FR-SYN-20 AC-11's list), `phone_sync_setup.ac.test.ts` (FR-VLT-01 AC-30, AC-32), `phone_sync_status.ac.test.ts`
  (FR-UX-07 AC-19, FR-SYN-20 AC-12, AC-15's statuses), `phone_sync_media.ac.test.ts` (FR-VLT-03 AC-7, FR-ATT-01 AC-18),
  `phone_sync_conflicts.ac.test.ts` (FR-SYN-03 AC-47, FR-SYN-04 AC-17, AC-18, FR-SYN-20 AC-4's reload),
  `phone_sync_quality.ac.test.ts` (FR-UX-03 AC-63, FR-UX-08 AC-32, FR-UX-05 AC-32, NFR-OTH-02 AC-30, FR-SYN-07 AC-4,
  NFR-SEC-01 AC-7's L5p part).
- **L1**: `app/test/android_sync.ac.test.ts` (§12.1's functions, the lists, the catalog), `app/test/release_plan_oauth.ac.test.ts`
  (AR-08 AC-8), `tools/qa/test/apk_check_sync.ac.test.ts` (NFR-SEC-01 AC-6, FR-SYN-20 AC-13's APK part, AR-08 AC-8, AC-9;
  D-2768).
- **LA**: the ACs' `app/e2e-android/android_sync.ac.test.ts`, `nightly_android_sync.ac.test.ts` (FR-SYN-02 AC-19, NFR-PERF-08
  AC-3, FR-SYN-20 AC-13's 10 minutes, D-2778); helpers `app/e2e-android/helpers/drive.ts`.

## 17. Edits other files need (for the owner)

| File | Change | Trailer |
| --- | --- | --- |
| `docs/acceptance/android-shell.md` NFR-SEC-01 AC-1 | the release APK declares `INTERNET`; the test APK doesn't (D-2704) | `AC-Test-Change` |
| android-shell.md NFR-SEC-01 AC-2 | `reqwest` also as the transport's, with CP-1's TLS crates (D-2705) | `AC-Test-Change` |
| android-shell.md AR-03 AC-9, RA2 | `ANDROID_ONLY`, `ANDROID` gain §10.1's twelve commands | `AC-Test-Change` |
| android-shell.md RA1, RA3, FR-VLT-01 AC-20/AC-21 | a synced vault opens without the permission screen (D-2708) | `AC-Test-Change` |
| android-shell.md RA4, FR-VLT-01 AC-23 | the chooser and the permission screen gain `Sync a vault from Google Drive` | `AC-Test-Change` |
| `docs/contracts/android-shell.md` §6, §7.1, §8, §10.4 | the plugin's new commands, `TEGG_TEST_REMOTE`, the manifest overlay, `apk-check`'s lists | — |
| `docs/acceptance/android-phone.md` FR-SET-01 AC-14 | `Sync` is listed after `Vault` (no longer "Not listed") | `AC-Test-Change` |
| android-phone.md RA9, RA10 | the three routes; `Conflicts` counts the engine's rows | `AC-Test-Change` |
| `docs/contracts/android-phone.md` §2.3, §9.8, §9.10, §10, §11 | `READ_COMMANDS`, Conflicts rows, Settings, the registry, the strings | — |
| `docs/contracts/android-edit.md` §10.6, §10.8 | the banner's sync text; the D7/D9 and Settings rows | — |
| `docs/acceptance/data-safety.md` FR-SYN-01 AC-1 | "no network calls", except the Android shell's sync transport (D-2002, D-2705) | `AC-Test-Change` if its test changes |
| data-safety.md FR-SYN-04 AC-2 | the hint list gains `(conflict <stamp>)` (D-2714) | `AC-Test-Change` |
| `docs/acceptance/android-sync.md` | the AC fixes of §19's CPs (CP-2, CP-3, CP-5, CP-7, CP-8, CP-13, CP-14, CP-24) | — (before the red tests) |
| `docs/test-strategy.md` §4 | layers L4s and L1d; TS-L2 lists the sync property | — |
| `docs/contracts/ms1-core.md` §3 | §7.1's vault calls, `rename_over`, `vault_key`, `fold_name` | — |
| `qa.config.json` | §15.5 | — |

## 18. What OC-4 settled, and what is open

| OC-4 result | Here |
| --- | --- |
| Android client, custom scheme with PKCE works; refresh token returned (item 1) | §8.5, §11.1: D-2702's main route; the fallback is not built |
| Refresh token 7 days in Testing; production lifetime unchecked (item 2, step H) | `NeedsSignIn` every 7 days until the app is published; **CP-20** |
| Access token 3599 s (item 3) | §8.5's 60 s margin |
| A Tegg save = update in place (item 5, D1); a new note = one new file (D2) | D-2717's wait is unneeded (**CP-3**); AC-4's shapes (**CP-7**) |
| Tegg's trash and a Finder move = a move of the same id, same md5 (D3, D5) | moves by id (**CP-5**); a phone `.trash/` move is a Drive move (**CP-13**) |
| A Tegg title rename = new id + old id trashed, the create ~3 s first (D4) | §5.6's order; fixture `changes-e-title-rename.json` |
| A drive.google.com trash = `trashed: true` on the same id, never `removed`; the Mac then deletes its file (D6) | D8 as a real delete matches the Mac (D-2716) |
| `.tegg-tmp`, `.DS_Store` never reach Drive; `.tegg/` does (item 6, setup) | RA20 unchanged; AC-4 (d) is defensive only |
| Two Drive files with one name show on the Mac as `Name.md`, `Name (1).md` (item 7) | D-2718 unchanged; the Mac's `(1)` is already a hint (D-757) |
| `revisions.list` works, an md5 per revision (item 8) | §5.8 matches revisions by md5 and time (**CP-9**) |
| Every `.md` has `md5Checksum` (item 9) | §8.2; a file without one is downloaded to compare |

Still open: step H (item 2) and the Stream/Mirror mode (the Results leave it blank; it doesn't change this contract).
Nothing was checked about resumable uploads, an invalid change token, or Drive's 403 reasons: the fixtures follow
Drive's published shapes, and OC-12 records what differs.

## 19. Points for the owner (CP-1…CP-24 → D-2733…D-2756, accepted as proposed)

| CP | Point | Proposal | Alternative | Affects |
| --- | --- | --- | --- | --- |
| CP-1 | **TLS for the transport.** Tauri's `reqwest` 0.13 on Android has only `json` and `stream`: no TLS backend, so HTTPS fails. Its `rustls` feature brings `aws-lc-rs` (a C build) and `rustls-platform-verifier`, which needs an Android component (AAR) and a JNI init. | Enable `reqwest`'s `rustls-no-provider` with the `ring` provider and `rustls-platform-verifier` (Android's own trust store), add its Android component to Gradle and init it from the plugin; NFR-SEC-01 AC-2/AC-7's crate check accepts exactly these crates. A build spike first; if it fails, the alternative. | The Kotlin plugin makes the HTTPS calls (`HttpsURLConnection`, Android's TLS and trust store; Rust hands it `HttpRequest` data): no new native crate (D-2705's own alternative) | §10.6, NFR-SEC-01 AC-2, AC-7, AR-03 AC-16 |
| CP-2 | **Where synced vaults live.** `files/vaults/` already holds the index folders (`files/vaults/<16 hex>/`, AppDirs' root is `files_dir`), so `files/vaults/<name>/` mixes vaults with machine-local data (D-2015's reason). | `files/synced/<name>/`; AC fix to FR-SYN-21 AC-1 and D-2708's path. | Keep `files/vaults/<name>/` and rely on `.tegg/vault.yml` and the ` (2)` rule to tell them apart | §10.4, FR-SYN-21 AC-1, FR-VLT-01 AC-30 |
| CP-3 | **D-2717's 2-minute wait.** OC-4 item 5: a Tegg save on the Mac is an update in place; D-2717 says the wait is dropped then. The only delete-and-create is a title rename, which has another name. | Drop the wait: D8 and D9 act in the run that sees the delete. AC fixes: FR-SYN-20 AC-3 bullets 2, 3; AC-4 (c); RA22 D8, D9; FR-SYN-03 AC-47's last bullet. | Keep it (§5.5's `gone` map); the phone shows a Mac-renamed note under both titles for ≥ 2 minutes | §5.5, FR-SYN-20 AC-3, AC-4, FR-SYN-03 AC-47 |
| CP-4 | **Custom Tab.** D-2702 names a Custom Tab; that needs `androidx.browser`. | Add `androidx.browser` (no permission, no service); fall back to `ACTION_VIEW` when no browser supports Custom Tabs. | `ACTION_VIEW` only (the full browser, no new dependency) | §11.1 |
| CP-5 | **Drive moves by id, phone moves by content.** D-2721 says "the same bytes (by checksum)"; the plan said "matched by path, not id". OC-4 D3, D5: Drive keeps the id on moves and saves. | A Drive move or rename of a recorded id is a local move, whatever the bytes; content rules then apply at the new path. Phone moves are found by BLAKE3 (the phone has no ids). | By checksum on both sides, as written (a moved and edited file would be a delete and a create) | §5.6, FR-SYN-20 AC-9 |
| CP-6 | **`INTERNET` only in the release APK.** Both APKs are Gradle `release` variants; the difference is the Rust `preview` feature. | A Gradle property `tegg.internet=true`, passed only with `--features preview` (`release-plan.mjs`, `android-test.mjs --release`), adds a release-only manifest that declares `INTERNET`. | A product flavour `sync` (renames Tauri's Gradle tasks) | §11.3, §15.1, NFR-SEC-01 AC-6 |
| CP-7 | **AC-4's shapes after OC-4.** (a) is what the Mac does; (b) and (d) never happened; (c) needs CP-3's wait; the real rename shape (D4) isn't in AC-4. | AC-4 keeps (a), (b), (d) (cheap and defensive), drops (c), and adds (e): a new id at a new name plus the old id trashed, the create first, also split over two runs: the phone ends with the new file, the old one deleted after the new one is down, the open note follows by `id`, no conflict copy. | Keep (c) with CP-3's alternative | §14.2, FR-SYN-20 AC-4 |
| CP-8 | **What "the sync state" is in AC-7 and FR-STO-07 AC-18.** Deleting all of `files/sync/<key>/` also deletes the pairing (folder id, account); the vault would then be unpaired and could only be set up again. | The records (`state.json`, `journal.jsonl`) are "the state" of AC-7; `pairing.json`, `settings.json`, `conflicts.json` stay. FR-STO-07 AC-18's "Deleting it" reads "deleting `state.json`". Deleting the folder unpairs the vault; Settings › Sync then shows `The vault's Drive folder can't be found` and `Remove from this phone`. | One state file holding everything; losing it unpairs | §6, FR-SYN-20 AC-7, FR-STO-07 AC-18 |
| CP-9 | **Which revisions are "between".** D-2720 assumes the record's revision id. OC-4 checked md5 per revision, not `headRevisionId`. | Identify revisions by md5 and `modifiedTime` only (§5.8). | Store `headRevisionId` in the record and compare ids (one more field, unchecked) | §5.8, FR-SYN-20 AC-10 |
| CP-10 | **Files over 5 MiB.** Drive's multipart upload takes 5 MB at most; FR-FMT-07 AC-42 has a 5 MiB file, and phone photos can be larger. | Resumable uploads above 5 MiB, in 8 MiB chunks (§8.1), with their own fixtures. | Refuse uploads over 5 MiB (listed as not synced) | §8.1, FR-FMT-07 AC-42 |
| CP-11 | **An invalid change token.** Drive's exact reply isn't checked. | Any 4xx other than 401, 403, 429 on a `changes` request is `CursorInvalid` (a full listing, never a loss). | Only 400/404 with `location: pageToken` | §8.4, FR-SYN-20 AC-8 |
| CP-12 | **Keeping a version of a settings file** when one stamp folder holds several copies (AC-19 has two). FR-SYN-04 AC-18 says "moves the copy's folder". | Move only that copy to `.trash/`; remove the stamp folder when it is empty. | Move the whole stamp folder (resolves its other copies too) | §5.7, FR-SYN-04 AC-18 |
| CP-13 | **Resolving a pair "trashes" the dropped file on Drive.** FR-SYN-04 AC-18 and FR-SYN-20 AC-5 say `trashed: true`; AND-3's actions move the file into `.trash/`, which D-2721 and FR-SYN-20 AC-9 make a Drive move (as Tegg on the Mac does, OC-4 D3). | A Drive move into `.trash/` (same id); `trashed: true` only for D6. AC fix to FR-SYN-04 AC-18 and FR-SYN-20 AC-5's last bullet. | A Drive trash for files the phone moved into `.trash/` (the Mac then deletes them instead of showing them in its Trash) | §5.6, FR-SYN-04 AC-18, FR-SYN-20 AC-5 |
| CP-14 | **How many tries for `Busy`.** AC-12 lists waits of 1, 2, 4, 8, 16 s (six tries) and says "after five failures". | Six tries (the first and five retries, 31 s of waits); the run ends after the sixth failure. AC fix to "after six failures". | Five tries (waits 1, 2, 4, 8 s) | §5.11, FR-SYN-20 AC-12 |
| CP-15 | **Two commands beyond RA26.** The flush before a run, the `hidden` and `visible` signals and the write trigger need the page (the editor's text is there); setup needs the count and the name before `Sync`. | `sync_signal` and `sync_preview` (§10.1). | Fold them: `sync_now { trigger }` for the signals, and `sync_pair { dryRun: true }` for the preview | §10.1, §10.5, RA26 |
| CP-16 | **Not-downloaded files without an index change.** FR-VLT-03 AC-6 needs links to Drive-only files to resolve; AR-04 AC-5 allows no `tegg-index` change. | The overlay `SyncedFs` lists them as placeholders (the core's existing FR-VLT-03 path); `Core::open_on` and `Vault::open_on` give it a real root. | A list of Drive-only paths passed to the index (an index change) | §5.10, §7.1, §7.2 |
| CP-17 | **Keeping the fakes out of the release.** | `tegg-sync`'s `fakes` feature is on in the Android build; its use is under `cfg(not(feature = "preview"))`, as `test-env.json` is; AR-08 AC-9 checks the string. | An app feature `test-remote` that `android-test.mjs` turns on (the release can't even link `DirRemote`; one more build flag) | §2.1, §10.9 |
| CP-18 | **New vault calls.** D-2716 asks for a base-checked delete; `discard_checked` already does it for conversions. | A new `delete_checked` for sync (same check, its own name), plus `move_checked`, `commit_staged`, `rename_over`, `open_on`, `vault_key`, `fold_name`, `remove_private_vault` (§7.1). | Reuse `discard_checked` and `rename_with` (a rename then rewrites the bytes and the inode) | §7.1 |
| CP-19 | **One Google account per phone.** Each vault has its own pairing; the token is one. | One sign-in for the app; each pairing stores the account id; a vault of another account shows `FolderGone`. `Sign out of Google` signs every vault out. | One sign-in per vault (several tokens) | §10.7, FR-SET-01 AC-16 |
| CP-20 | **The 7-day sign-in.** OC-4: a Testing-mode project ends refresh tokens after 7 days; step H checks production. | Publish the consent screen "In production" before the first release with AND-4 (no Google review under 100 users, the warning stays); OC-11 records it. Until then, `Sign in to Google again` weekly is expected. | Stay in Testing and accept a weekly sign-in | §18, OC-11 |
| CP-21 | **The run's flush handshake.** | The worker emits `sync:flush` and waits up to 1,000 ms for `sync_signal flushed`; a page that doesn't answer (dead renderer) doesn't block the run. | No wait: rely on autosave's own debounce (an edit typed 100 ms before a run could miss it, against FR-SYN-03 AC-47) | §10.5 |
| CP-22 | **Pending count for `Remove from this phone`.** AC-16 refuses with pending uploads "or open conflicts" but the text counts "changes". | `count` = pending changes + open conflict rows, shown with `sync.removeRefused`. | Two texts (one for conflicts) | §10.8, FR-SET-01 AC-16 |
| CP-23 | **`files` and the time on the card.** `{count} files` = paths with a record whose file is on both sides (Drive-only attachments not counted); `Last synced at` = the end of the last settled run. | As written. | Count Drive-only files too | §5.1, FR-SET-01 AC-15 |
| CP-24 | **The property test's file name.** The ACs name `prop_engine.rs`; AC test files must be `tests/ac_*.rs` for the AC coverage. | `crates/tegg-sync/tests/ac_engine_prop.rs`. AC fix to the real-app tests list. | Teach the coverage tool `prop_*.rs` | §16, FR-SYN-20 AC-14 |

## 20. Notes on the ACs (readings, not decisions)

- **AR-04 AC-5's "no change to `tegg-index`".** Read as: no sync-specific hook. FR-SYN-04 AC-17's hint pattern is in
  `tegg-index`'s `copy_bases` (§7.3), required by that AC on every platform.
- **FR-SYN-21 AC-1's "`sync_pair` for a shared-storage vault".** `sync_pair` always creates a new private vault; it
  refuses a `name` that is a path or names the open shared vault (`Unsupported`), and an existing paired one
  (`AlreadyPaired`) (§10.1).
- **FR-SYN-20 AC-8's "no metadata read of another file".** So there is no per-run check of the vault folder; folder
  changes come from the change list (§5.3).
- **FR-SYN-20 AC-12's "the run ends within 10 s with Offline".** A connect timeout of 8 s, no retry for `Offline`.
- **FR-SYN-20 AC-13's "`hidden` with uploads pending".** `pending` is the stat-only count of §5.1; a `touch` without a
  change hashes the file once and isn't pending.
- **RA20's "100 MB".** Read as 100,000,000 bytes, as `formatSize` shows sizes (§5.10, §12.6).
- **FR-SYN-04 AC-17's "`7 notes need a choice`".** The count of `phoneConflictRows` (§12.1), so the index's own
  `duplicateId` pair for a conflict copy isn't counted twice.
- **FR-SYN-06 AC-60's "one change-list request".** One `changes()` call; Drive returns `newStartPageToken` on that page
  when nothing more is pending.
- **OC-4 D4 and an edit on the phone.** When the Mac renames a note the phone changed, the old path becomes D9: the
  phone's version is uploaded again under the old name and listed `Deleted elsewhere, changed on this phone`, beside the
  Mac's renamed file. Nothing is lost; the owner chooses.
- **A Mac title rename across two runs** (the create in one, the trash in the next) leaves a short-lived `duplicateId`
  pair in Conflicts until the next run deletes the old file.

## 21. Amendments after the red tests (2026-12-06, BRD v1.352)

- **TLS (D-2757…D-2759).** CP-1's spike is GO: `rustls-platform-verifier` 0.7.1 (one copy, `cargo tree -d` in NFR-SEC-01
  AC-2's test), `reqwest` `rustls-no-provider`, `rustls` with `ring`, Kotlin `TeggTls.init(context)` first in the storage
  plugin's `load`, R8 keeps `org.rustls.platformverifier.**` and `TeggTls`'s native methods. The verifier's AAR is
  committed with a pinned SHA-256 (no build-time download). Android's revocation checks reach `c.pki.goog` and
  `o.pki.goog` over HTTP below `allowed_url`; NFR-SEC-01's Android exception names them. `allowed_url` accepts `:443`
  and compares hosts lower-cased (§4). `ring` stays until rustls 0.24.
- **Red-test decisions (D-2760…D-2784).** Stubs return wrong values (D-2760); `Engine::overlay` (§5.1, D-2761); the
  signatures of §5.6, §6.1, §9.1, §12.1, §15.1 (D-2762); the L5p wrapper `startSyncPhone` (§13.2, D-2764); the OAuth
  grep (§15.4, D-2767); the L1 test files and `ApkFacts`' `receivers`, `libHasClientId`, `libHasTestRemote` (§15.3,
  D-2768); the query order (§8.1, D-2769); `blake3` (§2.1, D-2770); `one` forms (§12.9, D-2771); `NeedsSignIn` before a
  sign-in (§10.7, D-2772); `requests.jsonl`'s `op` names (§9.3, D-2774); `sync_pair` with a path (§10.1, D-2776);
  `sync_now` offline (§10.1, D-2781). The AC fixes are FR-SET-01 AC-15's 26 files (D-2765), FR-SYN-06 AC-61's
  `mapa.png` (D-2777) and FR-SYN-20 AC-13's LA part in the nightly file (D-2778). §17's edits are done (D-2784).

## 22. Amendments after the build (2026-12-06, BRD v1.353)

- **Write order (D-2790).** In a run, a move made on the phone is sent to Drive before a download into the moved file's
  old path (§5.6). A group's copy takes over its member's Drive path once that path is free (§5.9).
- **Errors and statuses (D-2790).** Drive `Denied` and `Other` map to `Retrying` (§5.11). A paired folder without
  `.tegg/vault.yml` on the first run is `FolderGone`. `skipped.json` rows carry the Drive `id`.
- **Shell (D-2787).** `pairing.json`'s `ancestors` are nearest parent first, My Drive last (§6.1); `folderPath` is
  camelCase and follows renames and moves of the vault folder on Drive (D-2730). Leaving a synced vault calls
  `tegg_vault::Vault::forget(dirs, root)`.
- **Phone UI (D-2786).** No open vault reads as signed out; setup errors reuse the chooser's texts; ids
  `sync.confirm` and `sync.cancel`; the "not a Tegg vault" hint also at My Drive's root; an attachment auto-downloads at
  most once per session; the phone's Conflicts counts pairs.
- **Fakes (D-2790).** `MemRemote`'s log names a create by the new file's id; `trashed_bytes` includes the revisions of
  trashed files.
- **Tests (D-2785, D-2788, D-2789).** The AC test changes of the build are listed in the BRD's decisions.


## 23. After the QA review (2026-12-06, BRD v1.354; D-2792…D-2796)

### 23.1 The brake on mass deletes (FR-SYN-20 AC-16, D-2792)

- `SyncStatus` gains `DeletionsHeld { count: usize }` (TS `'deletionsHeld'`); `SyncStateDto` gains `held: number` (0 when
  nothing is held).
- A run's plan whose Drive trashes number more than 20 **and** more than 10 % of the pairing's records holds them all:
  the run sends no `trash`, runs its other steps, saves the held paths in `files/sync/<key>/held.json`
  (`{ "paths": [...] }`, NFC, sorted) and ends `RunOutcome::Stopped(SyncStatus::DeletionsHeld { count })`. While
  `held.json` exists every run ends so, and paths newly planned for trash join it.
- `pub enum HeldChoice { Trash, Download }`; `Engine::held(&self) -> Vec<String>`;
  `Engine::resolve_held(&self, vault: &Vault, choice: HeldChoice) -> RunReport` takes the run lock, then:
  `Trash` sends exactly the held trashes (a path changed on either side since then is planned afresh), `Download`
  downloads each held path's Drive version into its path (staged, `commit_staged` with base `None`; the record stays)
  and trashes nothing. Either removes `held.json` and runs a normal run after.
- Tauri command `sync_held(choice: 'trash' | 'download') -> ()` (a READ command in `phone-writes.ts`, like `sync_now`).
  Buttons `data-command="sync.heldTrash"` / `"sync.heldDownload"` on the Settings card and the status line's page.
  Strings: `sync.status.deletionsHeld` = `{count} files would go to Drive's trash` (with a `one` form),
  `sync.heldTrash` = `Move to Drive's trash`, `sync.heldDownload` = `Download them again`.
- `DirRemote`'s `ctl.json` needs nothing new: a test removes files on the phone to trip the brake.

### 23.2 D14 in an unfinished first run (FR-VLT-01 AC-31, D-2793)

Before `first_run_done`, D14 (new on both sides, other bytes) downloads Drive's version to
`conflict_copy_path(path, stamp, taken)` and records the copy against the Drive file, adds a `Both` conflict row, and
leaves the phone's file unrecorded; after the first run completes the next run uploads it as new (D2).

### 23.3 Removing a synced vault (FR-SET-01 AC-16, D-2794, D-2796)

- `Engine::retire(&self)`: takes the run lock (waiting for a run or fetch), marks the engine retired; later `run`,
  `fetch`, `resolve_held` return at once with `NotPaired` (`RunOutcome::Stopped(SyncStatus::NotPaired)` /
  `FetchError::NotPaired`). `sync_remove_vault` calls it after `detach` and before deleting anything.
- `Engine::pending(&self, vault) -> std::io::Result<usize>`: a failing local listing or `stat` is `Err`.
  `sync_remove_vault` refuses with `IpcError { code: "CantCheck" }` and the string `sync.removeCantCheck` =
  `Tegg can't check this vault's changes. Nothing was removed.`
- The refusal count adds the vault's recovery copies (`phone::recovery`'s files for that vault).

### 23.4 Other review fixes (D-2796)

- A `stat` error during the local scan stops the run as an I/O error (as a listing error does); the file is not read
  as deleted.
- A download whose Drive entry is unchanged since listing is checked against its `md5Checksum` before `commit_staged`;
  a mismatch is `Other` and the step is retried once (as an upload's check, §5.6).
- `release-plan.mjs`'s `oauthConfig` resolves symlinks before its "inside the repository" test and refuses a file
  whose mode allows group or other access.

## 24. Android fixes after 0.11.0 (2026-12-07, BRD v1.358; D-2812, D-2813)

### 24.1 The sync service (FR-SYN-20 AC-13, AC-17; D-2812)

- **Kotlin** (`app/src-tauri/tegg-android/android/`): `app.tegg.android.SyncService`, a `Service` declared in the
  plugin's manifest with `android:exported="false"` and `android:foregroundServiceType="dataSync"`, plus the
  `uses-permission` entries `FOREGROUND_SERVICE`, `FOREGROUND_SERVICE_DATA_SYNC`, `POST_NOTIFICATIONS`. In
  `onStartCommand` it calls `startForeground(1, notification, FOREGROUND_SERVICE_TYPE_DATA_SYNC)` and returns
  `START_NOT_STICKY`; `onTimeout` (Android 15's `dataSync` limit) stops it. The notification: channel id `sync`, name
  `Sync` (importance low, no sound), small icon the app's monochrome icon, title `Syncing {count} files…` (with a `one`
  form, the same words as `sync.status.syncing`), ongoing, silent, a tap opens `MainActivity`. Strings in the plugin's
  `res/values/strings.xml` (NFR-OTH-02): `sync_channel_name`, `sync_notification_title` (a `plurals`).
- **Plugin commands** (Rust → `TeggStoragePlugin`, not callable from the page): `syncService { action: "start" |
  "update" | "stop", count?: number }`. `start` calls `ContextCompat.startForegroundService`; a
  `ForegroundServiceStartNotAllowedException` (or any exception) is swallowed and reported as `{ started: false }`, and
  the run goes on. `update` re-posts the notification with the new count; `stop` calls `stopService`. `askNotifications`
  requests `POST_NOTIFICATIONS` on Android 13+ and resolves when the dialog closes (granted or not); below 13 it
  resolves at once.
- **Shell** (`mobilesync.rs`): `struct ServiceGuard`, created in `run_with` before `go(…)`. The progress callback calls
  `guard.transfers(remaining)`: the first call with `remaining > 0` sends `start { count: remaining }`, later ones
  `update { count: remaining }` (at most every 500 ms). `Drop` sends `stop` if `start` was sent, so every outcome,
  an error and a panic stop it. A run with no transfers sends nothing. `sync_held`'s run and `sync_fetch` (one file,
  on a tap) use no service.
- `sync_pair` calls `askNotifications` once per install, before its first run: the flag file
  `files/sync/notifications-asked` (empty) is written after the dialog closes; with it present nothing asks again.
- L4s: `ServiceGuard` takes a `Box<dyn Fn(ServiceCall)>` so tests record the calls (AC-17's L4s part).

### 24.2 Up to 4 transfers at once (FR-SYN-20 AC-18; D-2813)

- `EngineOptions` gains `pub transfers: usize` (0 is read as 1). `Engine::open` keeps it; the shell passes 4; every
  existing test that builds `EngineOptions` passes 1.
- In `exec`, step 2 (downloads) and step 4 (uploads) run their items on a scoped pool of `transfers` threads
  (`std::thread::scope`): each item does its remote call and then its own local write, record and progress, as today.
  The run's shared state (`recs`, the plan's late additions, the counters, the store) is behind a `Mutex` held only for
  the local part of an item, never across a remote call. Items keep their sorted order of *start*; their ends may
  interleave. Every other step stays one at a time. A failing item stops new items from starting; items in flight end;
  the run then ends with that error, as today.
- `Hooks` run on the item's thread; `HookPoint::AfterUploadRead` and `BeforeRecordSaved` keep their meaning per item.
- `MemRemote` gains `hold_transfers(bool)` and `release_one()` / `in_flight() -> usize` / `max_in_flight() -> usize`
  for AC-18.
- The property test (AC-14) runs its fixed seeds with `transfers: 1`, and its new seed of each push with 4 (printing
  the seed and `transfers`); a failure with 4 is replayed with 1 to tell an ordering bug from a rule bug.

### 24.3 `DirRemote` for AC-17

`ctl.json` gains `"delayMs": number` (each `download`, `create` and `update` waits that long before it answers) and
`fail` items gain `"after": number` (the rule applies from that many calls of `op` on). Test APK only, as all of
`DirRemote`.

### 24.4 Red-test readings (D-2815)

`ServiceGuard` and `ServiceCall` are in `app/src-tauri/src/syncservice.rs` (`tegg_app_lib::syncservice`, every target); `mobilesync.rs` uses them. The rest of RT-1…RT-13 is in BRD D-2815.

## 25. The online-only banner after 0.11.1 (2026-12-08, BRD v1.359; D-2818…D-2820)

ACs: `docs/acceptance/android-sync.md` FR-VLT-03 AC-8…AC-10. Nothing here changes what is read or indexed: every
placeholder of D-112 and D-2748 is still never read. Only what the banner counts changes.

### 25.1 Which placeholder stands for a note (`tegg-vault`)

- `tegg_vault::placeholder_note(path: &str) -> Option<String>` is a pure function on a vault-relative NFC path.
  - For an iCloud stub `<dir>/.<name>.icloud` it returns `<dir>/<name>` when `<name>` ends in `.md` (case-insensitive).
  - For any other path it returns the path itself when the path ends in `.md`.
  - It returns `None` when a folder component starts with `.` (`.trash/`, `.tegg/`, `.obsidian/`, …), and for every
    other file.
  - Examples: `Pages/.Horská chata.md.icloud` → `Pages/Horská chata.md`; `Pages/Jen v cloudu.md` → itself;
    `_attachments/.mapa.png.icloud`, `.trash/Pages/.Stará.md.icloud`, `_attachments/foto.png` → `None`.
- `VaultFs::is_on_demand(&self, path: &str) -> io::Result<bool>` is a new trait method that defaults to `Ok(false)`.
  `Arc<T>` forwards it. `SyncedFs` returns `true` for a Drive-only file that isn't on disk (its `placeholder(path)`).
  `Vault::is_on_demand(path) -> bool` wraps it (`false` on an error).

### 25.2 The core's count (`tegg-core`)

- `Core::placeholders()` is unchanged: every placeholder found at open, kept out of the index (FR-VLT-03 AC-2, AC-3).
- `Core::placeholder_notes() -> Vec<String>` is new. It holds the placeholders found at open for which
  `placeholder_note` is `Some` and `Vault::is_on_demand` is `false`, as paths on disk (the stub's own path for a stub).
- `VaultInfo.placeholders`, on the Mac and the phone, is `placeholder_notes().len()`.
- `CoreEvent::Placeholders { count }` carries the same number and isn't sent when it is 0.
- D-1936's views migration keeps reading `placeholders()`.

### 25.3 Stubs on Drive (`tegg-sync`)

- Each run that lists Drive collects the paths of the remote files that `place` leaves out as `Ignored` and for which
  `placeholder_note` is `Some`. They are the notes the stubs stand for, sorted, without duplicates.
- `Engine::icloud_stubs() -> Vec<String>` returns them. The engine saves them in its state folder as `stubs.json`
  (a JSON array of strings), next to `skipped.json`, and loads them at `Engine::open`, so the count survives a
  restart without a run. An upload-only run keeps the last list, unless the state has no stub files and its view
  came from a walk (*QA review, D-2823*).
- Stubs are never downloaded, uploaded, trashed or recorded. RA20 is unchanged.
- *(Build, D-2822)* Because stubs aren't recorded, a run built from the change list can't see stubs found earlier.
  The engine also keeps the stubs' Drive files (`stub-files.json`: `id`, `parent`, `name`, `size`) and adds them to
  that run's view unless the change list touched them. A state without `stub-files.json`, such as a pairing made by
  0.11.1, walks Drive once instead of reading the change list. Any run that walks for this reason, upload-only too,
  saves the stub files, so the walk isn't repeated (*QA review, D-2823*). `crates/tegg-sync/tests/stub_files_walk.rs`
  checks that the walk transfers and changes nothing, and covers a stub renamed in place and a stub folder moved.

### 25.4 The DTO and the page

- `SyncStateDto` gains `icloudStubs: number`, which is `icloud_stubs().len()`, and is 0 for `route: 'shared'`.
- On the phone the banner region `Offline files` shows when `vault.placeholders + icloudStubs > 0`, with
  `banner.placeholdersPhone` and that sum as `{count}`. A vault without built-in sync has an `icloudStubs` of 0. The
  page re-reads `sync_state` after `sync:status` goes back to `upToDate`.
- Settings › Sync shows the same text as a line in `phone-sync-lines` when `icloudStubs > 0`.
- The Mac keeps `banner.placeholders`.
- New catalog entry `banner.placeholdersPhone`:
  - one: `{count} note is only an iCloud placeholder, so its content isn't on this phone. Download it on the Mac that keeps it in iCloud.`
  - other: `{count} notes are only iCloud placeholders, so their content isn't on this phone. Download them on the Mac that keeps them in iCloud.`
- The fake core (`app/ui/test/`) gains `icloudStubs` in its sync state, and a way for a test to set it.

### 25.5 Red-test readings (D-2822)

The red tests are in commit e0ae788c: `crates/tegg-core/tests/ac_sync_banner.rs`, `crates/tegg-sync/tests/ac_engine_stubs.rs`
and `app/webkit/phone_sync_banner.ac.test.ts`. They're in new files, since adding to an existing AC file needs an
`AC-Test-Change` trailer (TS-I3).

- **`placeholder_note` beyond §25.1's examples:**
  - `Quick Notes/.Nápad.MD.icloud` → `Quick Notes/Nápad.MD`, keeping the case.
  - `.tegg/types/.Kniha.md.icloud` and `PDFs/.plán.pdf.icloud` → `None`.
  - A hidden `.md` at the vault's root, such as `.x.md`, is left open.
- **AC-8's Mac part:** the Mac keeps `banner.placeholders`, and FR-VLT-03 AC-4 covers it. "Names 2 notes" is checked
  as `placeholder_notes().len() == 2`, the event's count and the phone banner on the fake.
- **AC-9:**
  - `PDFs/plán.pdf`'s file is the file at that path, on demand by RA20.
  - "Links resolve" means no Broken links group mentions them.
  - Its L5p part isn't in the red commit: the fake's `VaultInfo.placeholders` is whatever the test passes in, so it
    can't fail first.
- **AC-10:**
  - "Replaced on Drive" means the stub is trashed and `Nápad.md` created.
  - "Survives a restart" means `Engine::open` without a run at L4s, and a fresh start without `sync_now` at L5p.
  - An upload-only run keeps the list.
- **Settings › Sync's line** is found by the class `phone-sync-lines`. The banner also shows on `settings/sync`.
- **`CountingFs`** in tegg-core's tests doesn't pass `is_on_demand` through, so overlay tests wrap their own layer.


## 26. Computers in the chooser (2026-12-08, BRD v1.362; D-2821, D-2824)

ACs: `docs/acceptance/android-sync.md` FR-VLT-01 AC-33, AC-34. OC-5's results are in `qa/manual/and-4-oc5-computers-guide.md`.

### 26.1 The remote (`tegg-sync`)

- `Remote::computers(&self) -> Result<Vec<RemoteEntry>, RemoteError>` is a new trait method. It returns the computers
  under Drive's Computers: folders the user owns that have no parent, never My Drive itself, not trashed, in any
  order. The default implementation returns an empty list.
- `DriveRemote::computers` sends one `files.list` with
  `q=mimeType='application/vnd.google-apps.folder' and 'me' in owners and trashed=false`, reading every page with
  the adapter's usual fields. It keeps the entries without `parents` whose id isn't `root()`'s.
- `MemRemote::computer(&self, name: &str) -> RemoteId` makes a computer: a folder with no parent, outside My Drive.
  `MemRemote::computers` lists them. Its `folders`, `children`, `get`, `changes` and transfers work under a computer
  as under My Drive. `DirRemote` keeps the default (no computers).
- `changes.list` sends no `restrictToMyDrive` (D-2825, §8.1), so the feed reports changes under a computer.
- The engine is unchanged. A pairing's `ancestors` end at the computer, and `folder_path` and the engine's re-read of
  the chain give `<computer>/<folders>/<vault>`, for example `My Mac/Trezor`.

### 26.2 The shell and the DTO

- `SyncFoldersDto` gains `computers: DriveFolderDto[]`:
  - Without `parent`, it holds the computers, sorted by name like `folders`, each with `isVault: false`.
  - With a `parent`, it is empty.
- `sync_folders { parent }`, with a computer's id or a folder under it, lists its folders like any folder.
  - `path` reads from the computer: `My Mac`, `My Mac/Trezor`.
  - `parentId` is `null` for a computer, so Back returns to the first page.
- `folder_path` (the shell's) adds `My Drive` at the top only when the chain reaches My Drive.
- `sync_pair` accepts a folder under a computer like a My Drive folder, with the same `.tegg/vault.yml` check
  (D-2035's text otherwise). The pairing's `folderPath` is `My Mac/Trezor`.
- The fakes:
  - The WebKit fake (`app/webkit/phone-sync.ts`) gains computers in its Drive tree, so a test can set them.
  - The fake core's `sync_folders` returns `computers`.

### 26.3 The page

- On the first page, below My Drive's folder rows, when `computers` isn't empty:
  - a heading `Computers` (`sync.computers`, a level-2 heading);
  - one row per computer, with the icon `laptop`, the computer's name, and a chevron.
- A tap on a computer row opens it like a folder. Rows and the path line are user content (`data-user-content`).
- New catalog entry `sync.computers`: `Computers`.
- Boards `MobileSync` A3b, A3c draw these pages; the section heading has the chooser's section-label style.
- The vault chooser follows board `MobileSync` A1:
  - a synced vault in `Recent vaults` reads `Tegg's own storage` (`chooser.android.ownStorage`) under its name instead of its private path;
  - D-2910 (FR-VLT-01 AC-35): the vault switcher's menu (`VaultSwitcher`, `app/ui/src/shell/Frame.tsx`) does the same for a `RecentVaultDto` with `synced: true`: `menu-sub` reads `chooser.android.ownStorage`, and a `span.vault-mark` (cloud icon, `sync.mark`) follows the text;
  - `Folder path` shows the placeholder `/storage/emulated/0/…`.
- `setup::folder_path` (`tegg-sync`) is the shell's path rule, tested in `crates/tegg-sync/tests/setup_folder_path.rs`.

## 27. Renaming a note on the phone (2026-12-27, BRD v1.556; D-3601)

ACs: `docs/acceptance/android-sync.md` § "Renaming a note on the phone".

### 27.1 The core (`tegg-jobs`)

- `Jobs::allow_note_rename(&self)`: on an engine with bulk jobs off (`disable_bulk`), `start_note_rename`, `start` with
  `JobOp::NoteRename`, `JobOp::Undo` / `JobOp::Redo` of a note rename, and `resolve_interrupted` of an interrupted note
  rename, undo or redo work as on the desktop. Every other op, `start_import` and every other interrupted job stay `Unsupported`.
  Without the call nothing changes. On an engine with bulk jobs on it has no effect.
- An engine that is dropped while a note rename, its undo or its redo waits for the page's worker ends the job without
  removing its journal, and the files left get no journal line: the next open lists it in `interrupted()` (both platforms).

### 27.2 The shell

- `open_synced` calls `core.jobs().allow_note_rename()`. A vault in shared storage never gets it.
- `note_rename`, `job_undo` and `job_redo` join `commands::ANDROID` (after `daily_backlinks`; after `job_retry`), the
  Android handler and `capabilities/android.json`; they leave RA2's group J and `ANDROID_EXCLUDED`.
- `note_rename` and `job_resolve_interrupted` are refused with `Unsupported` while the vault's first run is unfinished.
- `android_recovery_get { path, id? }`: without a copy for `path`, the copy of the note with `id` whose own path has no
  file any more is moved to `path` and returned.
- `sync_remove_vault` also removes the vault's job journals (`jobs/<vault key>/`).
- `SyncStateDto` gains `canRename: boolean`: true for the open vault with `route: builtIn` whose first run has finished.
- A job that ends (`done`, `cancelled`, `failed`) is a `Wrote` trigger, so its last files are uploaded 5 s later; so
  is a resolved interrupted job.

### 27.3 The page

- `NotePage` shows `TitleField` inside the Note tab's `h1` when `syncState()` has `route: builtIn` and `canRename: true`
  and the note is editable as FR-EDT-01 AC-21 says. `enterkeyhint` is `next`, as on a draft (android-edit §7.2).
- `Saver.holdForRename(title)` (both platforms) compares the file with the version the editor holds before `note_rename`.
  When it differs, the note is saved instead, which shows the merge banner. It writes nothing, so `Undo` restores the
  title from before the rename. `flush()` waits for the rename's end (at most 60 s) when edits other than the title are
  unsaved, and then writes them; `flush({ composing: true })` never waits.
- System Back commits a focused `Title` before it goes back, as it commits a property field.
- `PhoneFrame` shows `JobStatus` and `NotUpdatedEntry` in one row above the bottom bar (`.phone-jobs`), and `App` shows
  the interrupted-rename banners (with `canRename`) and `NotUpdatedList` on the phone with the desktop's texts. The list closes on Back.
- `Undo rename` stays out of the phone's commands: the status has `Undo`.

### 27.4 Fakes

- `app/webkit/phone-sync.ts`: `syncFake({ canRename })` (default `true`), so `sync_state` answers it. The fake core's
  `note_rename`, `job_undo` and `job_redo` are the desktop's.

## 28. Removing a synced vault that isn't open (2027-01-01, BRD v1.563; D-3609, D-3616)

ACs: FR-VLT-01 AC-43, AC-44, AC-45. The list itself: ms3-shell §12.6.

```rust
// tegg-sync
/// What §10.8's refusal counts for a synced vault nobody has open: `Engine::pending` plus the open conflict rows, over the
/// engine's own overlay. `Err` when the files can't be listed. Reads only: the vault isn't
/// remembered, and no request is sent.
pub fn closed_vault_pending(engine: &Engine, root: &Path, dirs: &AppDirs) -> io::Result<usize>;
/// D-3616: the vault's Drive folder is deleted, trashed or not this account's, or the pairing is lost. One `Remote::get`;
/// without an answer, the status the last run saved.
pub fn folder_gone(remote: &dyn Remote, state_dir: &Path) -> bool;
```

- `sync_remove_vault { path?: string, anyway?: boolean }`. `folder_gone` → `FolderGone` before any count, with and without `path`, and before the start gate is taken for a closed vault. `anyway: true` is the owner's answer to that refusal: no count, no journal check, no request. Without `path`, or with the open vault's: §10.8 unchanged. With another path: it must be a vault in Tegg's own storage (`is_synced_root`), else `NotPaired`. Under the start gate, so that it can't be opened meanwhile:
  1. an engine of an earlier opening that may still be finishing a run is retired (§23.3), which waits for it;
  2. a rename's journal (`jobs/<vault key>/<id>.json`, §27.2) → `CantCheck`; else the count is `closed_vault_pending` plus the vault's recovery copies; above 0 → `NotSynced`, an error → `CantCheck`, and nothing is removed;
  3. the copy goes as below.
  The open vault, its worker and the start state are left alone.
- **Order of the removal, with and without `path`** (`app/src-tauri/src/syncremove.rs`; replaces §10.8's): the private folder leaves `synced/` in one rename to `files/removing/<vault key>`, then the sync state, the index folder and the journals go, then the recovery copies and the place on the list, and the files last. A removal that is cut short can so never leave a vault with files missing beside a sync state that knows them, which the next run would send to Drive's trash. `setup` finishes what an earlier run of the app left, and keeps the state of a vault synced again under the same name.
- The page shows the question and the refusals of Settings › Sync (`sync.remove…` keys). `Remove` is `data-command="sync.remove"`'s dialog, not a new command.
- `app/webkit/phone-sync.ts`: `sync_remove_vault` with a `path` other than the open vault's checks `closedPending` (default 0) and `cantCheck`, drops the entry from `recent`, and doesn't change the start state.
