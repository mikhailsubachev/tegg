# MS4 Jobs Interface Contract (slice 4C)

- **Status:** draft, 2026-10-17. Written before the 4C red tests. Follows D-267…D-269, D-290, D-291, D-382 and the 4C decisions D-383…D-399 (BRD v1.60); corrected after the red tests by D-400…D-413 (BRD v1.61).
- **ACs:** [docs/acceptance/rename.md](../acceptance/rename.md) (FR-FMT-08 AC-5…AC-10, FR-LNK-03 AC-7…AC-20, FR-HIS-04 AC-4…AC-6, FR-UX-07 AC-8…AC-11, FR-SYN-06 AC-10, AC-11) and the existing criteria it lists. Where this contract and the ACs disagree, the ACs win and this contract is corrected before the red tests.
- **Builds on** [ms4-links.md](ms4-links.md) (§1 one resolution rule, §3.1 free stems), [ms3-shell.md](ms3-shell.md) (§5 fake core, §13 editor and autosave), [ms1-core.md](ms1-core.md) (`Vault`, `FileVersion`), [architecture.md](../architecture.md) §5.6. Everything there stays valid unless this contract changes it.
- **Clients.** One job model for every bulk operation. 4C ships the engine and **note rename** only. Tag rename/delete and merge (D-290, D-392) ship with 4D-lite; key rename, value removal, type/folder move and type delete with 4E (v1.0, D-372); the Capacities import with slice I1 (v1.0, D-801; its engine, text ops and journal are specified in [v1-import.md](v1-import.md), which this contract references in §1, §2.2, §4 and §8; it was "import with MS7" before D-801). Their op shapes and flags are defined here so later slices only add planners (§9).

Until a part is implemented it exists as a stub that compiles and returns a deliberately wrong result, so a test fails on its assertion, never on a build or import error (TS-I1).

---

## 1. Job model

`plan → confirm (if the kind needs it) → backup (if the kind needs it) → write → report`.

| Kind | `needsConfirm` | `backup` | `undoable` | Cancellable in | Ships |
| --- | --- | --- | --- | --- | --- |
| `note-rename` | no (D-268) | no (D-269) | yes (D-385) | `planning` (D-393) | 4C |
| `tag-rename`, `tag-delete` | yes | yes | no (zip, D-395) | `planning`, `confirm`, `backup` | 4D-lite |
| `merge` | yes | yes | no (D-290) | `planning`, `confirm`, `backup` | 4D-lite (D-392) |
| `key-rename`, `value-remove`, `type-move`, `folder-move`, `type-delete` | yes | yes | no | `planning`, `confirm`, `backup` | v1.0 |
| `test-backup` | no | yes | no | `planning`, `backup` | 4C, only with `TEGG_TEST=1` and in Rust tests (FR-HIS-04 AC-5) |
| `import` | no (the caller's preview confirms before `start`; D-1554, v1-import §9.1) | yes, only for an existing vault that holds a `.md` outside `.tegg/` or whose type file the run changes (D-1549 (5)); never for a new vault | no (D-1523, D-1549 (8)) | `queued`, `planning`, `backup` (D-110) | v1.0, slice I1 ([v1-import.md](v1-import.md) §9) |

- **One job at a time** (D-393): a FIFO queue in the core. A job whose files overlap a running job waits for it. `job_start` returns at once with the `jobId`; the job runs on the core's job thread.
- **Phases:** `queued`, `planning`, `confirm`, `backup`, `writing`, `done`, `cancelled`, `failed`. `done`, `cancelled` and `failed` are final.
- **Cancelling a `queued` job (D-1554, v1-import §9.1).** `cancel` accepts any job in the `queued` phase, of every kind, whether or not its kind lists `queued` in `JobKind::flags().cancellable` (already so on main before slice I1): the job is marked cancelled and ends `cancelled` when the job thread reaches it, without changing a file. Slice I1 adds that a queued `import` leaves the queue at once: it ends `cancelled` with a final `job:progress` event right away, without reaching `planning`. No other kind changes.
- **A job whose target is not the open vault (D-1520, D-1549 (6); v1-import §9.1).** An `import` into an existing vault is a job of that vault's own engine (`Jobs::start_import`): it queues with that vault's jobs only, and it finishes as long as that vault's `Core` lives, whichever vault the window shows. An `import` into a new vault runs on a private engine over the temporary folder `<name>.tegg-importing`: it has no `Core`, waits for no job, makes no other job wait, and reads and writes nothing in the open vault. Both report `job:progress` with `kind: "import"`.

## 2. Crate `tegg-jobs` (new, `crates/tegg-jobs`)

Platform-neutral (AR-03): depends on `tegg-vault`, `tegg-index`, `tegg-format`; no Tauri, no desktop APIs. `tegg-core` owns a `Jobs` instance and exposes it (§4).

```rust
pub type JobId = u64;

pub enum JobOp {
    NoteRename { path: String, title: String },          // title as committed (NFC, trimmed by the core)
    Undo { job: JobId },                                  // undo of an undoable job (D-385)
    Redo { job: JobId },
    TestBackup { paths: Vec<String> },                    // FR-HIS-04 AC-5 only
    // 4D-lite / v1.0 (shape fixed now, planners return NotImplemented until their slice):
    TagRename { from: String, to: String },
    TagDelete { tag: String, keep_text: bool },
    Merge { keep: String, others: Vec<String> },
    KeyRename { r#type: String, from: String, to: String },  // not planned: keys are fixed for good (D-806); the shape stays, the planner returns NotImplemented
    ValueRemove { r#type: String, key: String },
    TypeMove { path: String, to_type: String },
    FolderMove { r#type: String, to_folder: String },
    TypeDelete { r#type: String, objects: TypeDeleteChoice },
}

pub struct JobPlan {
    pub job: JobId,
    pub kind: JobKind,
    pub files: Vec<PlannedFile>,      // files whose text may change, in path order
    pub renames: Vec<(String, String)>, // (from, to) vault paths; for note-rename at most one
    pub creates: Vec<String>,
    pub trashes: Vec<String>,
    pub counts: PlanCounts,           // { files, links } (links: occurrences the planner expects to rewrite)
}
pub struct PlannedFile { pub path: String, pub version: FileVersion, pub ops: Vec<TextOp> }
```

### 2.1 Planners

- **Note rename.** Input `{path, title}` (and `from_title` through `start_note_rename`). A commit is a no-op (empty plan, nothing written) when the title, NFC and trimmed, is empty or equals both the stored title and the title when the edit started; the autosave may already have written the new title while typing (D-394), so equality with the stored title alone isn't enough. Refused with `JobError::NotRenamable` for a Daily Note (D-320), for `_templates/` and `.trash/` paths (D-391: the caller writes only `title:` there), and for a path whose last read was not UTF-8 (D-180). New stem `s′ = free_stem(folder(path), sanitize(title))` (ms4-links §3.1, D-384) where the note's own current stem is treated as free, so a case-only change keeps the same stem key (FR-FMT-08 AC-8). The stem is chosen when the job starts, never at the keystroke (FR-FMT-08 AC-10). Files: the note itself (title + self-links, D-389) and every note `S ≠ N` outside `.trash/` with at least one link that **resolves to N under D-291 from S** (index link records), including `_templates/` (D-391) and Daily Notes. Links in code (links.md AC-3) are never extracted and so never planned.
- **Undo / redo** (§7) plan from the undo record, not the index.
- **Case-only and same-key renames (D-402).** A new stem whose key (NFC, case-folded) equals the note's own current stem key is never a collision, whatever other files share that stem elsewhere in the vault.
- **The plan is a hint.** Every file is re-read at write time and checked against `version` (§5).

### 2.2 Text ops and the transformer (D-82)

Rust never edits Markdown (architecture §3). Each planned file's new bytes come from a `Transformer`:

```rust
pub enum TextOp {
    RetargetLinks { from_stem: String, from_path: String, from_title: String,
                    to_stem: String, to_path: String, to_title: String, paths: Vec<String> },
    SetTitle { title: String, now: String },  // the renamed note only; also touches `modified` (FR-FMT-11)
    // later: RenameTag, RemoveTag, RenameKey, RemoveValue, SetType, MergeInto
    // slice I1 (v1.0): ImportScan, ImportNote { spec }, ImportNew { spec }: specified in v1-import §7.1, not here
}
pub enum Transformed { Bytes(Vec<u8>, Vec<Edit>), Unchanged }
pub struct Edit { pub start: usize, pub end: usize }  // byte range in the input that was replaced

pub trait Transformer: Send + Sync {
    /// `source`: the vault path of the file (for relative Markdown links). Pure: same input, same output.
    fn transform(&self, source: &str, bytes: &[u8], ops: &[TextOp]) -> Result<Transformed, TransformError>;
}
pub enum TransformError { Unavailable, Timeout, Engine(String) }
```

- **In the app** the transformer is the UI's `@tegg/doc` worker: the core emits `job:transform { requestId, source, text, ops }`; the UI answers `job_transform_result(requestId, result)` (§4). Timeout 10 s per file → that file is skipped with reason `io` (§5); the job continues.
- **In Rust tests** `tegg_jobs::testing::NodeTransformer::start(script)` / `from_repo(root)` runs one persistent `node packages/doc/dist/transform-cli.js` process (JSON lines: `{id, source, text, ops}` → `{id, result | error}`, D-405; built by `npm run build` in `packages/doc`), so L4 and L2 bytes come from the real engine. `tegg_jobs::testing::FailingTransformer` covers the error paths.
- **Import ops (slice I1; [v1-import.md](v1-import.md) §7.1).** `TextOp::ImportScan` (read-only: the result's text is JSON, never written to disk), `ImportNote { spec }` (a source note's text → an object file's text) and `ImportNew { spec }` (empty input → a media object's or the report Page's text) use this same `transform` call, CLI line protocol and worker bridge; their specs, JSON shapes and rules are v1-import's. `testing::NodeTransformer` gains `pid()` and `start_quiet(script)` (stderr to the null device; v1-import §12.1, §13).
- Which links `RetargetLinks` rewrites: in the source document, every link node (wikilink, embed, Markdown link; body and every frontmatter string value, D-388) whose target **resolves to the old path** from `source` (the same D-291 rule, implemented in `@tegg/doc` `resolve` with the vault path list the op carries in `paths`). The op therefore carries `paths: Vec<String>` (the vault's note paths before the rename); the TS side does not query the core.

### 2.3 `@tegg/doc` additions

```ts
export type TextOp =
  | { op: 'retarget-links'; fromPath: string; fromStem: string; fromTitle: string;
      toPath: string; toStem: string; toTitle: string; paths: string[] }
  | { op: 'set-title'; title: string; now: string };
export type Transformed = { kind: 'bytes'; text: string; edits: { start: number; end: number }[] } | { kind: 'unchanged' };

/** Applies `ops` in order (D-82). Byte offsets in `edits` are UTF-8 offsets into the input. */
export function transform(source: string, text: string, ops: TextOp[]): Transformed;

/** The link rewrite alone (FR-LNK-03 AC-7, AC-9, AC-20). Same edit rules as `transform`. */
export function rewriteLinks(source: string, text: string, op: Extract<TextOp, { op: 'retarget-links' }>): Transformed;
```

**Link form rules (D-383).** For each matching link, only these bytes change:

| Written | Rewritten to (`toStem` = `Gama`) |
| --- | --- |
| `[[Alfa]]`, `![[Alfa]]` | `[[Gama]]`, `![[Gama]]` |
| `[[Alfa#Úvod]]`, `[[Alfa#^b1]]` | `[[Gama#Úvod]]`, `[[Gama#^b1]]` (subpath kept) |
| `[[Alfa\|text]]` | `[[Gama\|text]]`; an alias exactly equal to `fromTitle` becomes `toTitle`, or is dropped when `toTitle == toStem` |
| `[[Pages/Alfa]]`, `[[Alfa.md]]` | `[[Pages/Gama]]`, `[[Gama.md]]` (path and extension forms kept) |
| `[label](Alfa.md)`, `[label](../Pages/Alfa.md)` | the URL gets the new relative path, percent-encoded as the original was (spaces as `%20` if the original encoded them, else `<…>` form kept); the label is never changed |
| non-embed wikilink without an alias, when `toTitle` needs one (sanitized stem ≠ title) | `[[Q3 plan budget\|Q3: plan/budget]]`, also with a subpath `[[Q3 plan budget#Úvod\|Q3: plan/budget]]` |
| embeds | never get an alias |
| `![](Alfa.md)`, `![](Alfa)` (an image whose destination names the note) | as a Markdown link (since 4E-1: the Markdown links of every link op include image destinations, QA 4E-1 4 N6) |

- Written target text is NFC (FR-FMT-12); everything outside the replaced ranges is byte-identical (CRLF, missing final newline, NFD elsewhere, quoting style).
- `set-title` writes `title:` with `formatScalar` quoting and updates `modified` with `now` (FR-FMT-11; editor AC-10 rules). Aliases are compared with the title as it was when the edit started (D-394): the caller passes it as `fromTitle`, not the autosaved intermediate.
- A worker entry `app/ui/src/jobs/worker.ts` wraps `transform`; `app/ui/src/jobs/bridge.ts` answers `job:transform` events.

## 3. File operations

- **Note rename write (D-389, FR-SYN-06 AC-11).** One atomic step: the new bytes are written to a temp file in the folder, then renamed to the new path with `RENAME_EXCL`, then the old path is removed after a base check. The index sees one `rename(from, to)`; `Pages/Gama.md` never holds the old title. A taken name at that moment (external create) → the planner's next free stem is used (`Gama (2)`), never an overwrite (FR-FMT-08 AC-10).
- **Case-only rename**: the new bytes replace the file atomically under its old spelling, then `VaultFs::rename_case` changes only the case, so the note always exists under one of its two names.
- **Files that aren't valid UTF-8** are never transformed or written by a job (D-180, NFR-REL-03): skipped `readOnly`, also on Retry and Finish.
- **Retry** never rewrites the renamed note in place (it would get the new title under its old name); its row answers `changed`. Retry after an undo or redo reverses or re-applies only the link. Retry accepts only a row the job skipped (else `NotFound`), and answers `changed` without writing when the rename has been undone or its note is no longer at the new name; an undo removes that rename's rows from the list (D-433).
- **Other files** are written with `Vault::write(path, bytes, base)` (ms3-shell §13.1): `Unchanged` is counted `unchanged` (FR-SYN-06 AC-10); `Conflict`/`Gone` are skips (§5). Exactly one write per affected file.
- **Delete** (later kinds) moves to `.trash/` keeping the relative path. **Moves** use the free-stem rule in the target folder.
- New `tegg-vault` method: `Vault::rename_with(from, to, bytes, base) -> Result<FileVersion, VaultError>` (the atomic step above); errors `NameTaken`, `Conflict { disk }`, `Gone`.

## 4. Core API and IPC

```rust
impl Core {
    pub fn jobs(&self) -> &Jobs;
}
impl Jobs {
    pub fn set_transformer(&self, t: Arc<dyn Transformer>);
    pub fn start(&self, op: JobOp) -> Result<JobId, JobError>;          // queued; planning starts when the queue reaches it
    pub fn plan(&self, job: JobId) -> Option<JobPlan>;
    pub fn confirm(&self, job: JobId) -> Result<(), JobError>;          // kinds with needsConfirm
    pub fn cancel(&self, job: JobId) -> Result<(), JobError>;           // NotCancellable outside the allowed phases
    pub fn wait(&self, job: JobId, timeout: Duration) -> Option<JobReport>;
    pub fn report(&self, job: JobId) -> Option<JobReport>;
    pub fn retry(&self, job: JobId, path: &str) -> Result<RetryOutcome, JobError>;
    pub fn last_undoable(&self) -> Option<JobId>;
    pub fn interrupted(&self) -> Vec<Interrupted>;                       // §8
    pub fn resolve_interrupted(&self, job: JobId, choice: Finish | Undo) -> Result<JobId, JobError>;
}
pub enum JobError { NotRenamable, Busy, NotCancellable, NotFound, NotImplemented, BackupFailed(String), Core(String) }  // String: no crate cycle (D-405)
impl Jobs {
    /// The IPC path: `from_title` is the title when the edit started (D-394); `JobOp::NoteRename` uses the stored title.
    pub fn start_note_rename(&self, path: &str, title: &str, from_title: &str) -> Result<JobId, JobError>;
    pub fn editor_open(&self, path: &str);                              // §9
    pub fn editor_close(&self, path: &str);
    pub fn transform_result(&self, request: u64, result: Result<Transformed, TransformError>);
    #[doc(hidden)] pub fn set_point_hook(&self, hook: Option<PointHook>); // §5.1, tests only
}
```

**Import (slice I1; [v1-import.md](v1-import.md) §9, §12.1).** `Jobs` gains `pub fn start_import(&self, job: Arc<dyn ImportJob>) -> Result<JobId, JobError>`: the seam through which the `tegg-import` crate runs a job inside this engine's queue, phases, backup, cancel and progress; `JobOp` is unchanged. `cancel` accepts an `import` job that is still `queued` (§1). `Host` gains, with stub defaults, `stage_new`, `commit_new`, `discard_staged`, `file_id`, `write_hooked`, `discard`, `remove_temp`, `remove_empty_dir` and `local_append`; their signatures and rules are v1-import §12.1 and §12.2. No IPC command is added in I1 (v1-import §14).

`CoreEvent` gains `JobProgress(JobProgress)` and `JobTransform { request: u64, source: String, text: String, ops: Vec<TextOp>, live: bool }`.

| Command | Arguments | Returns | Notes |
| --- | --- | --- | --- |
| `note_rename` | `path`, `title`, `fromTitle` | `{ jobId, toPath }` | Starts a `note-rename` job. `toPath` is the planned path; the final one is in the report. Errors: `NotRenamable`. Same-stem commits (FR-FMT-08 AC-8) still run as a job (only the note, `renames: []`). |
| `job_cancel` | `jobId` | — | `NotCancellable` outside the allowed phases. |
| `job_confirm` | `jobId` | — | Not used by 4C's UI. |
| `job_report` | `jobId` | `JobReportDto \| null` | |
| `job_retry` | `jobId`, `path` | `{ outcome: 'written' \| 'unchanged' \| 'skipped', reason? }` | Re-reads the file's **current** bytes and version and transforms them (D-398); never uses the job's old base. |
| `job_undo` | `jobId` | `{ jobId }` | Starts the undo job (§7). `NotFound` after quit or a vault switch. |
| `job_redo` | `jobId` | `{ jobId }` | |
| `job_transform_result` | `requestId`, `result: TransformedDto \| { error }` | — | Answer to `job:transform`. |
| `job_interrupted` | — | `InterruptedDto[]` | §8. The app reads them from `VaultInfo.interrupted` (`vault_current`, `vault_open`), so opening a vault sends no extra call. |
| `job_resolve_interrupted` | `jobId`, `choice: 'finish' \| 'undo'` | `{ jobId }` | §8. |
| `backups_list` | — | `BackupDto[]` | FR-HIS-04 AC-6; UI ships with 4D-lite (D-396). |
| `backup_restore` | `name` | `{ jobId }` | Backs up the current state first. |

```ts
type JobProgressDto = { jobId: number; kind: JobKind; phase: Phase; done: number; total: number;
  counts?: { written: number; unchanged: number; skipped: number } };          // counts on the final event
type JobReportDto = { jobId: number; kind: JobKind; phase: 'done' | 'cancelled' | 'failed';
  renamed?: { from: string; to: string };
  written: string[]; unchanged: string[];
  skipped: { path: string; reason: SkipReason }[]; error?: string };
type SkipReason = 'changed' | 'missing' | 'placeholder' | 'readOnly' | 'io';
type TransformedDto = { kind: 'bytes'; text: string; edits: { start: number; end: number }[] } | { kind: 'unchanged' };
```

- **Events:** `job:progress` (`JobProgressDto`), `job:transform` (`{ requestId, source, text, ops }`). Progress rules: FR-UX-07 AC-8 (`done` never decreases, `total` fixed from `writing`, at least one event per 500 ms, final event with counts).
- `vault:changed` is still emitted per written file, after the index has been updated and links re-resolved (ms4-links §1). Test-only shortcut (4E-1, QA 6 F1): the WebKit fake core sends a folder move's renames as one event when the notes are moved, so the L5 tests don't measure the app's re-reads per event; the real event stream is measured by the L6 test `fr_sto_01_ac13_progress_and_restore_on_500_objects_in_the_real_app`. Coalescing these events in the UI (or per job in the core) is a follow-up.

## 5. Base versions and skips

- At write time each file is read again. If its version is not `same_content` as the planned one, or the plan predates an own write to it, the file is **skipped** with `changed` and nothing is written to it (NFR-REL-02, FR-LNK-03 AC-15). `missing`: the file is gone. `placeholder`: an online-only file (ms2-core placeholders). `readOnly`: a file the editor opens read-only (not UTF-8, NFR-REL-03). `io`: any other error, including a transformer error or timeout.
### 5.1 Job points (D-404, tests only)

`JobPoint::{AfterPlanning, AfterRead { path }, TempWritten { path }}` are reported to the hook set by `Jobs::set_point_hook` on the job thread (it may block). `AfterPlanning` is still in `planning`; `AfterRead` and `TempWritten` are in `writing`. `TempWritten` is reported when the new bytes are ready and right before the base-checked write (`Vault::write`, which makes its own temp file and rename under the vault lock), so an external change at that point is caught by that check (the renamed note's own rename re-checks its base after its temp file, §3).

- No automatic retries. `job_retry` is the only retry, per file, from the current bytes.
- The skipped files form the **"link not updated" list** (D-398): kept in memory per vault until quit, never written to disk; a successful retry removes the row.

## 6. Backups (D-57, FR-HIS-04)

- Location `~/Library/Application Support/Tegg/backups/<vault-hash>/`, name `<UTC yyyymmdd-hhmmss>-<kind>.zip`. Contents: every `.md` file and every file under `.tegg/`, UTF-8 (NFC) names; attachments only when the job touches them. Rotation: 10 per vault; the 11th deletes the oldest (data-safety AC-2, AC-3).
- Written before the first vault write; failure → the job ends `failed` with `BackupFailed`, and nothing in the vault is written (data-safety AC-1).
- `note-rename` makes no zip (D-269, FR-HIS-04 AC-4). The engine is tested in 4C through `test-backup`; the Settings › Backups UI ships with 4D-lite.

## 7. Undo and redo (D-385, D-395)

- The undo record of a `note-rename` holds the rename pair, and for every written file its pre-job bytes and post-job version. It lives in memory until quit or a vault switch. Only `note-rename` is undoable in the MVP.
- **The note first (D-433):** undo and redo move the renamed note before any linking file; if it can't move (changed since, or its old name taken by another note) no linking file is changed and all are listed as not updated.
- **Undo is a job** (`JobOp::Undo`, kind `note-rename`, no zip): for each written file whose current version equals its post-job version, write the pre-job bytes (renamed note: rename back with §3's atomic step; if the old name was taken meanwhile, nothing moves, D-433); any other file is skipped with `changed` and listed (FR-LNK-03 AC-14). Redo re-applies the same bytes under the same checks.
- UI entry points: ⌘Z / ⇧⌘Z in the renamed note (title or body) right after the rename, undo or redo, before any other edit; palette `Undo rename` (last undoable job); the status toast's `Undo` for 5 s.
- A linking note open in an editor is undone and redone through the editor with the reversed (or forward) retarget op, like §9; the renamed note itself is moved back on disk and its page follows (§9).

## 8. Crash recovery (D-387)

- While a `note-rename`, its undo or its redo writes, the core keeps a journal at `~/Library/Application Support/Tegg/jobs/<vault-key>/<jobId>.json`: the kind, the link op and the new title, and one entry per file (path, target path, its bytes when the job started, and for undo/redo the bytes to write). `<jobId>.log` gets one line per entry when it is done: the version written (`W`, size and hash) or nothing written (`N`). Bytes are stored as hex. Both files go when the job reaches a final phase. Job ids start above the highest id with a journal on disk, so a new job never overwrites an unresolved journal.
- On open, `VaultInfo.interrupted` lists them; the UI shows `Renaming "<old>" was interrupted: <done> of <total> links updated` with `Finish` and `Undo`.
  - **Undo**: each file the job wrote that is still exactly the logged version gets its bytes from before the job (the note its old name too); a file changed since is left alone (NFR-REL-02).
  - **Finish**: files not done yet get the job's change from their current bytes, only if they are still what the job found and valid UTF-8; for a rename whose note wasn't renamed yet, the note is renamed first, and if that fails nothing else is changed.
- **Import (v1.0, slice I1; D-1523, v1-import §9.6).** While an `import` into an existing vault writes, the core keeps `<jobId>.json` (`kind: "import"`, the space as `title`, the source's name, the number of files to create, the backup zip's name) and a `<jobId>.log` in the same folder, each line appended and synced: `D` (before a folder the run creates), `C` (before a file the run creates: the intent, with the size and hash of its bytes), `T` (the temp file's file id, before the rename), `K` (after the rename: the run created the file), `N` (a create that failed: nothing at that path is the run's) and `R` (before an extended type file is replaced, with its bytes from before and the version written). No file of the run exists that the log doesn't name, and no file is removed that the log doesn't prove the run created: equal bytes are never the proof, so a byte-identical file that arrived at a planned path is left alone. On open, `VaultInfo.interrupted` lists it with `kind: "import"` (`from` the source's name, `to` empty, `done` the `K` lines) and the app offers **`Undo` only**: a file with a `K` line (or, after a kill between the rename and that line, a file with the logged file id) that still has exactly the logged bytes is removed, a changed one is kept and listed; an `R` file gets its earlier bytes back through the base-checked write (still the earlier bytes: nothing to do; neither version: kept and listed); the run's temp files are removed whatever their age; a `D` folder is removed when empty; then the journal goes. `Finish` answers `NotImplemented`: an import is never resumed. A failed import does the same roll-back in its own process. An import into a new vault keeps no journal: its temporary folder and marker are the recovery (v1-import §9.5).
- **The interrupted import's banner (slice I2, v1-import-window §6.4).** The UI shows `job.interrupted.import` (`Importing “{space}” was interrupted: {done} of {total} files written`; `{space}` = `title`) with **`Undo` only** (`job.undo` → `job_resolve_interrupted(job, 'undo')`), no `Finish`. A **live** import is not interrupted: `Jobs::interrupted` leaves out an import journal whose job is in this engine's state and not final (the same test as `resolve_interrupted`'s `Busy` guard), so a reattached vault or a reload never offers `Undo` for the running import (v1-import-window §1.2).
- `.tegg-tmp` leftovers older than one minute are removed by the vault open (data-safety AC-4, `Vault::clean_temp_files`); an import's `Undo` removes its own at once (above). A case-only rename never leaves the note only in a temp file: its bytes are replaced in place, then only the case of the name changes (§3).

## 9. Editor, watcher and index

- **Open notes (D-386).** For a planned file open in an editor (the UI registers open paths with `editor_open(path)` / `editor_close(path)`, new commands), the core does not write it. It emits `job:transform` with `live: true` in the payload; the UI applies the returned edits as one transaction to the live document (one undo step in that note), and its autosave writes the file through `note_write` as usual. The job counts it `written` when that save lands, or `skipped: changed` if the editor is closed first without saving.
- **The renamed note while open.** The title commit (`NotePage`, ms3-shell §13) calls `note_rename`; until the job has moved the note (or finished without moving it) the autosave holds its writes, and a write already on its way to the old path is treated as stale and redone at the new path. The editor keeps its document; when the job reports `renamed`, the route is replaced (not pushed) with the new path, and history entries for the old path are rewritten (FR-FMT-08 AC-5). Autosave of `title:` while typing stays (D-394).
- **Watcher.** Own writes and renames are registered as own events and not re-processed (echo suppression, ms2-core §3).
- **Index.** Updated per written file inside the job, links re-resolved before `vault:changed` (ms4-links §1).

## 10. UI

- `app/ui/src/jobs/`: `worker.ts`, `bridge.ts` (§2.3), `status.tsx` (status element), `notUpdated.tsx` (the list), `jobs.ts` (`renameNote(path, title, fromTitle)`, `undoLast()`, `subscribe(onProgress)`).
- **Status element** (FR-UX-07 AC-9): `role="status"`, no dialog. Text keys `job.rename.running` (`Updating links in {count} notes`), `job.rename.done` (`Updated links in {count} notes`) with `Undo` (`job.undo`) for 5 s, `job.rename.cancel` (`Cancel`). Nothing is shown when no other file is rewritten.
- **List** (FR-LNK-03 AC-16): status entry `job.notUpdated.count` (`{count} links not updated`, plural); rows with title, path, reason (`job.skip.changed` `changed by another app`, `job.skip.missing` `missing`, `job.skip.placeholder` `not downloaded`, `job.skip.readOnly` `read-only`, `job.skip.io` `could not be written`; D-406), `Open`, `Retry`; `Retry all`. Accessible names: list `Links not updated`, buttons `Retry <title>`, `Retry all`.
- **Commands** (FR-UX-03): `job.undoRename` (`Undo rename`), `job.showNotUpdated` (`Show links not updated`).
- **Interrupted job** banner: `job.interrupted` with `job.finish`, `job.undo`; an interrupted import: `job.interrupted.import` with `job.undo` only (§8, slice I2).
- **Imports (slice I2, v1-import-window §2.4, §6).** The job store (`jobs/jobs.ts`) and this status element **ignore** `job:progress` with `kind: "import"`; an import's status is the Import window's own status element (`import/ImportStatus.tsx`), driven by `import:progress`. `bridge.ts` also answers the import's `import:transform` requests (`import_transform_result`), listening from app mount with or without a vault.
- **Merge button** (D-392): relabelled `Coming in MS4 (4D)`.

## 11. Fake core additions (ms3-shell §5)

The fake implements every command of §4 over its in-memory files, using the real `@tegg/doc` `transform` in-process (no worker) and the TS `resolve` for planning. `FakeCoreHandle` gains:

```ts
jobs(): Promise<JobReportDto[]>;
holdJob(phase: 'planning' | 'writing'): Promise<() => Promise<void>>;   // pauses the next job before that phase; returns release()
skipOnWrite(path: string, reason: SkipReason): Promise<void>;           // the next job write to `path` is skipped with `reason`
```

`writeControl` (D-309, D-363) covers job writes. The registered-commands check (ms3-shell §5) includes the new commands.

## 12. Test layout

- **L1** `packages/doc/test/rewrite_links.ac.test.ts` (FR-LNK-03 AC-7, AC-8, AC-9, AC-11 bytes; FR-FMT-08 AC-6 `sanitize` cases), `app/test/jobs_catalog.ac.test.ts` (plural keys).
- **L2** `packages/doc/test/rewrite_links.property.ac.test.ts` (FR-LNK-03 AC-20), `crates/tegg-jobs/tests/ac_property_rename.rs` (FR-LNK-03 AC-19, `NodeTransformer` + in-memory `VaultFs`; fixed seed + one random seed per push, 10 × 1,000 nightly).
- **L4** `crates/tegg-jobs/tests/ac_rename.rs` (FR-FMT-08 AC-6…AC-8, AC-10; FR-LNK-03 AC-7…AC-15, AC-18 conflict path; FR-SYN-06 AC-10, AC-11), `crates/tegg-jobs/tests/ac_job_engine.rs` (FR-HIS-04 AC-4, AC-5; FR-UX-07 AC-8, AC-10), `crates/tegg-jobs/tests/ac_sync_rename.rs` (FR-LNK-03 AC-15 with the sync simulator).
- **L5** `app/webkit/rename.ac.test.ts` (FR-FMT-08 AC-5 gestures, AC-7, AC-9; FR-LNK-03 AC-14 gestures, AC-15 list and Retry, AC-16, AC-18; FR-UX-07 AC-9).
- **L6** `app/e2e/ms4_rename.ac.test.ts` (FR-FMT-08 AC-5; FR-LNK-03 AC-13, AC-14 one round trip, AC-16 one skipped file; FR-UX-07 AC-9 on the hub; FR-HIS-04 AC-6 is `[MS4]` with 4D-lite), `app/e2e/nightly_rename_crash.ac.test.ts` (FR-LNK-03 AC-17, nightly), benchmark `app/e2e/perf_rename.ts` (FR-UX-07 AC-11). Every L6-marked AC has its `app/e2e/` test in the red commit (D-382).
- **Fixture:** `tests/fixtures/vaults/rename/` with its README, byte-exact, in its own commit before the tests (NFD and CRLF files).
- **`qa.config.json`:** new steps for `crates/tegg-jobs` (`cargo test`) at push; the transform CLI build runs before them.
- **AC-Test-Change** in the 4C build commit: editor FR-EDT-01 AC-10's "links stay unchanged" part (now FR-LNK-03 AC-7), daily-notes FR-DLY-08 AC-10 (now FR-FMT-08 AC-9).

## 13. Contract choices (no owner decision needed)

1. The transformer is a trait so the engine is tested in Rust against the real `@tegg/doc` through Node, and the app's worker is only a transport.
2. `RetargetLinks` carries the vault's path list so the TS side can apply the D-291 rule per link without calling back into the core; the core and `@tegg/doc` resolution are kept equal by the ms4-links shared corpus.
3. A same-stem title commit runs as a one-file job, so there is one path for every title commit and undo works the same way.
4. Open notes are rewritten through their editors (D-386) and counted when their save lands; a job therefore can finish after a short wait on autosave (≤ the autosave debounce).
5. Journals hold pre-job bytes as hex in JSON: small for a rename, and readable without the app for support.

---

## 14. Slice 4E: type moves and schema rewrites (D-803…D-818)

- **Status:** draft, 2026-10-27, written before the 4E-1 red tests; corrected after them by D-819…D-833 (BRD v1.104). **ACs:** [docs/acceptance/type-moves.md](../acceptance/type-moves.md) (approved; D-810…D-818). Where this section and the ACs disagree, the ACs win and this section is corrected before the red tests. §14.1…§14.8 are 4E-1; §14.9 is 4E-2's outline, completed before its red tests (D-818).
- Everything in §1…§13 stays valid unless this section changes it.

### 14.1 Kinds (changes §1)

| Kind | `needsConfirm` | `backup` | `undoable` | Cancellable in | Part |
| --- | --- | --- | --- | --- | --- |
| `type-move`, one note (`Change type…`, a single Inbox convert) | no (the mapping dialog, when shown, is the UI's step before `job_start`) | no (board G) | yes, journal of §8 (D-812) | `planning` | 4E-1 |
| `type-move`, more than one note (bulk Inbox convert) | no (the UI's dialog confirms) | yes | yes, in memory (D-812) | `planning`, `backup` | 4E-1 |
| `folder-move` (folder save, tidy) | no (D-805: no confirmation) | yes, only when it moves something (D-811) | yes, in memory | `planning`, `backup` | 4E-1 |
| `value-remove` | yes | yes | yes, in memory | `planning`, `confirm`, `backup`, `writing` (§14.9) | 4E-2 |
| `type-delete` | yes | yes | yes, in memory | `planning`, `confirm`, `backup`, `writing` (board F2) | 4E-2 |
| `key-rename` | — | — | — | — | never (D-806; `NotImplemented`) |

The `inbox` kind's `SetType` change (ms5-capture §7.3) is replaced by `type-move` for converts; its other changes stay.

### 14.2 Ops and errors (changes §2)

```rust
pub enum JobOp {
    // … §2 unchanged, then:
    /// One or more notes to `to_type` (a type key). `mapping` applies to every note (D-813: one mapping per type pair);
    /// `review`: write `review: reviewed` too (an Inbox convert, D-557).
    TypeMove { paths: Vec<String>, to_type: String, mapping: Vec<PropertyMap>, review: bool, bulk: bool }, // bulk: a group of a bulk convert (its zip, D-837)
    /// `to_folder: Some(f)`: the folder save of `r#type` (D-805), every object of the type outside `f` and its
    /// subfolders. `None` with `r#type: None`: the tidy job over every defined type (D-811).
    FolderMove { r#type: Option<String>, to_folder: Option<String> },
    ValueRemove { r#type: String, key: String },                 // 4E-2
    TypeDelete { r#type: String },                               // 4E-2 (D-809: one path; `TypeDeleteChoice` goes)
}
/// One schema property of the old type (D-813: only schema properties are mapped).
pub struct PropertyMap { pub from: String, pub to: MapTarget }
pub enum MapTarget { Property(String), Content }
pub enum JobError { /* … */ NotMovable, UnknownType, NoChange }
```

`TypeMove` replaces the §2 shape `{ path, to_type }` (no planner existed). `NotMovable`: a Daily Note, Tag, Image or PDF object as source, one of those types as target, a file last read as not UTF-8 (D-180), or a path under `.trash/` (FR-STO-04 AC-12). `UnknownType`: `to_type` has no definition. `NoChange`: the target is the note's current type. A note in `_templates/` gets only its `type:` line changed: no mapping, no `modified`, no move (D-829).

### 14.3 Planners (4E-1)

- **Target path** of a moved note: `<folder of the type>/<stem>.md` at the folder's root (D-811), the stem kept unless a note in that folder has it, else `free_stem(folder, stem)` (D-291, D-384; a stem the note already shared with a note elsewhere stays, §14.8a). A note already directly in or under the target folder doesn't move (its type change is still written).
- **Type move.** Per note: `MapProperties` (§14.4) and `SetType` on the note itself (4E's `set-type`: `type` and `modified` only; `SetReview` too only when `review`, D-826), then the rename to the target path. Linking notes get `HoldTargets` (D-838): every note linking to the moved note, and every note linking to another note with the moved note's new stem (a duplicate the move could take over); `@tegg/doc` rewrites each link whose resolution before and after the move differs, so it keeps its target (a path form stays a path form; a name gets the shortest resolving form with the written text as alias). Only the old type's schema properties are mapped; the planner turns a narrower target into Content (D-808); a bulk convert is one job per source type (D-837, the UI groups). The moved note gets `KeepTargets` (§14.4).
- **Folder move.** Notes: every indexed object whose `type` matches a defined type (D-239) and lies outside that type's folder and its subfolders, minus the exemption list (§14.6); with `to_folder`, only `r#type`'s objects and the folder of the type file is written by the caller before the job (`type_patch`, §14.7). Each note: the rename;  the link op of §14.3a on itself and on linking notes as above; `modified` is not touched (FR-STO-01 AC-8). Never: notes without `type` (FR-TYP-10), undefined types (D-121), `_templates/`, `.trash/`, non-Markdown files. An empty plan ends `done` with no zip, no write and no progress event after `planning` (D-811).
- **Placeholders** and files with a pending conflict (`Host::has_conflict`, below) are skipped `placeholder` / `changed` and left for the next tidy run (D-805).

### 14.3a The link op of a move (QA N1, D-810, D-838)

Every file of a `type-move` or `folder-move` job (the moved notes and every linking note) gets one `relink { moves, paths, files }` with the moves that really happen: before the first rename the engine checks each moved note (placeholder, read, version, UTF-8) and settles its name (a name taken meanwhile, or by another move of the job, takes the next free stem; so does a name taken during the rename itself, from the note's own stem and avoiding the job's other names, never `Beta (2) (2)`). For each link, `relink` resolves it before (from the file's old path over `paths`) and after (from its new path with every move applied); when they differ it is rewritten to keep its target: a path form stays a path form (FR-STO-04 AC-7), a name gets the shortest form that resolves with the written text as alias (D-838, FR-STO-04 AC-8, AC-9), a Markdown link gets the relative path (spaces and parentheses encoded outside `<…>`, D-825). A rename that still fails or takes another name at the last moment: the notes written after it use the moves that really happened, and the moved notes already renamed get a corrective `relink` that updates their undo row and journal line (no second row). Names given out by the job are reserved, in the planner and in the check (`Host::free_stem_avoiding`). Notes whose type changes in place are written directly, never through an open editor, and so are their undo and redo (exact bytes, base-checked as §7): the link op holds no type change. The page that started the change holds its saver and reloads the note; any page with the note open takes such a write as an external change (FR-SYN-03: reloaded when clean, the merge dialog otherwise). Undo and redo of files written through an editor use the job's final `relink`. Relative Markdown links and images to files that aren't notes (`files`: the vault's other files outside hidden folders) follow a moved note by path arithmetic, only when the relative reading names one of them: a file name that resolves by name (dialect §6.2), a vault-root path or an address without a scheme isn't broken by the move and stays as written (D-810). A transform request carries only the paths and files the file's text can name (their stem or name occurring in the text or in a copy with `%XX`, backslash escapes and numeric or basic named character references decoded; a destination written with another named reference, such as `&ccaron;`, isn't matched: such a link from a moved note to a note that stays is left as written and can break, a known limit; a destination with a backslash escape, `Tom\&Jerry.md`, isn't resolved by `markdownLinks` at all, in any link op); the job keeps `moves`, `paths` and `files` once, shared by every file's op, and the reversed op of its undo is built once when the job ends. In §14.3, the planner's `KeepTargets` / `HoldTargets` are markers the write step replaces by this op. Linking notes are those with a backlink to a moved note or to another note of its new stem (D-838).

### 14.4 Text ops (changes §2.2, §2.3)

```rust
pub enum TextOp {
    // … §2.2 unchanged, then:
    /// D-804, D-813: `map` in old schema order; `labels` are the old properties' display names for the Content lines.
    MapProperties { map: Vec<(String, MapTargetDto)>, labels: Vec<(String, String)> },
    /// D-810: rewrite links in this note that would resolve to another file from `to_path` than from `from_path`.
    KeepTargets { from_path: String, to_path: String, paths: Vec<String> },
    HoldTargets { from_path: String, to_path: String, paths: Vec<String> },   // D-838, one move (kept for its L1 tests)
    Relink { moves: Vec<(String, String)>, paths: Vec<String> },               // §14.3a: the link op the jobs write
    RemoveKey { key: String },                                    // 4E-2 (D-814)
}
```

```ts
export type TextOp =
  | /* … existing … */
  | { op: 'map-properties'; map: { from: string; to: string | 'content' }[]; labels: Record<string, string> }
  | { op: 'keep-targets'; fromPath: string; toPath: string; paths: string[] }
  | { op: 'hold-targets'; fromPath: string; toPath: string; paths: string[] }
  | { op: 'relink'; moves: { from: string; to: string }[]; paths: string[] }
  | { op: 'change-type'; type: string; now: string | null; id?: string }
  | { op: 'remove-key'; key: string }
/** D-813: the Content lines of `map-properties`, exported for the dialog's preview and the L1 tests. */
export function contentLine(label: string, value: unknown): string        // `**Autor:** Frank Herbert`
```

- **`map-properties`, edge cases** (QA): a target key the note already has takes nothing; that row goes into the content. Non-string scalars are written as stored (`0123`, `1.50`); an alias shows the value it stands for, and an entry whose anchor an alias uses is left in place.
- **`map-properties`** (D-804, D-813): a `Property(k)` with `k ≠ from` renames the key in place (value bytes kept, D-230); `Property(from)` leaves the line; `Content` removes the entry (its value lines and full-line comments directly inside its block; a comment line above it goes with it, FR-STO-04 AC-6) and adds `contentLine` at the start of the body, in `map` order, then one blank line. Values: scalars as stored without quotes, dates as `YYYY-MM-DD`, lists joined with `, `, relations as their `[[links]]`, booleans `true`/`false`; empty values write nothing. Keys outside `map` are untouched.
- **`keep-targets`** (D-810): for each link node, resolve from `fromPath` and from `toPath` with `paths`; when they differ, rewrite it to resolve as before: a relative Markdown link gets the relative path from the new folder (same encoding style as §2.3's table), a wikilink or embed gets the shortest path form that resolves (`[[Quick Notes/Plán cesty|Plán cesty]]`; the alias is the written text when there was none; embeds never get an alias). Bytes outside the replaced ranges are unchanged.
- **Percent-encoding** (D-825): a rewritten relative Markdown link encodes only the characters the original encoded (`../Quick%20Notes/Plán.md` → `../Knihy/Plán.md`), in `retarget-links` and `keep-targets`.
- **`retarget-links`** keeps its §2.3 rules; with `fromStem == toStem` only path forms and relative Markdown links change (FR-STO-04 AC-7).

### 14.5 Writes (changes §3)

A move is `Host::rename(from, to, bytes, base)` (`Vault::rename_with` across folders, creating folders), the same atomic step as a note rename; `NameTaken` at that moment → the next free stem, never an overwrite. New `Host` methods (default bodies are stubs, TS-I1):

```rust
fn type_folder(&self, r#type: &str) -> Option<String>;       // the type file's folder, NFC
fn defined_types(&self) -> Vec<String>;                       // keys with a valid definition
fn objects_of(&self, r#type: &str) -> Vec<String>;            // indexed objects whose `type` matches (D-239), no templates, no .trash
fn schema(&self, r#type: &str) -> Vec<HostProperty>;          // key, name, value type, relation targets
fn has_conflict(&self, path: &str) -> bool;                   // a pending FR-SYN-04 conflict
fn local_exempt(&self) -> Vec<String>;                        // §14.6, by id
fn set_local_exempt(&self, ids: &[String]);
```

`HostProperty { key: String, name: String, kind: String /* R10 type key */, to: Vec<String> /* relation targets */ }`. `MapTargetDto` is `String` (a property key) or the literal `content`.

### 14.6 Undo (changes §7, D-812)

- Every 4E-1 job keeps the §7 record (a bulk convert's group of one journals as a single move) (renames, pre-job bytes and post-job version per written file). `Jobs::last_undoable` covers them; `job_undo` / `job_redo` work for them; a file changed since is skipped `changed` and listed. A single-note `type-move` writes the §8 journal (banner text `job.interrupted.typeMove`: `Changing the type of "<title>" was interrupted: <done> of <total> links updated`); multi-file jobs keep no journal (their zip is the recovery, ms4-tags §5.3).
- **Exemptions** (D-812, D-839, D-840). Undoing a tidy `folder-move` adds the moved notes to `<Application Support>/Tegg/jobs/<vault-key>/tidy-exempt.json` (`{ "version": 1, "ids": [...], "paths": [...] }`: ids, and NFC paths for notes without an `id`); the tidy planner skips them. Any job-driven type change of a note, or a folder save of its type, takes it off the list (old and new paths). Undo of a folder save restores `folder:` (its write is in the undo record) and exempts nothing. Scope (N11): a type changed outside a job (the source view, another app, a type file's `folder:` edited by hand) leaves the list as it is; the next folder save or type move of those notes clears it.

### 14.7 Core API and IPC (adds to §4)

| Command | Arguments | Returns | Notes |
| --- | --- | --- | --- |
| `type_move_plan` | `paths: string[]`, `toType` | `TypeMovePlanDto` | Read-only: the R101 rows (`{ from, name, kind, value: string \| null, default: string \| 'content', offered: { key: string; name: string }[], fixed: boolean }`, D-821) and `needsDialog`. Backed by `Core::type_move_plan(paths, to_type) -> TypeMovePlan`, the one implementation of R101 (D-833); a fixed row keeps its target in `offered`. |
| `type_move` | `paths: string[]`, `toType`, `mapping: { from: string; to: string }[]`, `review: boolean` | `{ jobId }` | Errors `NotMovable`, `UnknownType`, `NoChange`. |
| `type_patch` | unchanged | | A folder-only patch is checked against `base` first (`Conflict`, NFR-REL-02). A `setFolder` op is not written by the command: it starts a `folder-move` job with the new folder, and the job writes `folder:` as its first write after the zip (D-822), so Cancel or a failed zip leaves the type file unchanged. The result is the `TypeDto` as before (the UI follows the job through `expectFolderMove` and `job:progress`); with nothing to move the folder line is written directly. The Rust `Core::type_patch` stays a type-file write (D-820). |
| `folder_move_preview` | `type`, `folder` | `{ count: number }` | Read-only: B1's `Saving moves <n> …` count. |
| `tidy_now` | — | `{ jobId: number }` | Tests and the palette only; the core starts the tidy job itself at vault open (after the first index and once the transformer is set) and after 30 s without a watcher event, only when the vault was opened with its watcher (D-819); a skipped stray starts a new 30 s period after its skip (D-832). `TEGG_TEST_QUIET_MS` overrides the 30 s. |
| `job_undo`, `job_redo` | unchanged | | Accept 4E-1 jobs. |

`JobProgressDto.kind` gains `type-move`, `folder-move`; `JobReportDto` gains `moved: { from: string; to: string }[]`.

### 14.8 UI, fake core and tests (4E-1)

- `app/ui/src/types/ChangeTypeDialog.tsx` (board A; from `Change type…` and the Inbox's `Convert to…` when `needsDialog`), `app/ui/src/types/FolderField.tsx` (B1 help text from `folder_move_preview`), `app/ui/src/jobs/status.tsx` gains the R99 texts of A, B2 (keys `job.typeMove.done` `Now a {type}`, `job.folderMove.running`, `job.folderMove.done`, `job.folderMove.tidy`, `job.folderMove.skipped`), `job.undo.*` commands of R100. The Inbox's convert calls `type_move` with `review: true` (replaces the `set-type` single write and the bulk `inbox` `SetType`).
- **Test points** (D-823): `JobPoint::BeforeBackup`; the fake core's `holdJob('backup')` and `setConflict(path)`; at L4 the test host answers `has_conflict`. Hook `TEGG_TEST_FOCUS_FOLDER` focuses `Folder in the vault` (D-831). The `job.undo.*` commands are always registered and run only while a matching job is undoable (D-830). `ChangeTypeDialog` props: `{ plan, fromName, toName, targetNames, onConfirm, onCancel }` (D-821).
- **Fake core** (§11): `type_move_plan`, `type_move`, `folder_move_preview`, `tidy_now`, the `type_patch` folder job, undo of both kinds, over its files with the real `@tegg/doc`; `FakeCoreHandle.tidyExempt(): Promise<string[]>`.
- **Test layout:** L1 `packages/doc/test/type_moves.ac.test.ts` (`map-properties`, `contentLine`, `keep-targets`, `retarget-links` path forms), `app/test/type_moves_catalog.ac.test.ts`; L2 `packages/doc/test/type_moves.property.ac.test.ts` (FR-FMT-07 AC-26, 4E-1 ops); L4 `crates/tegg-jobs/tests/ac_type_move.rs`, `ac_folder_move.rs` (with the sync simulator and an injected quiet period); L5 `app/webkit/type_moves.ac.test.ts`; L6 `app/e2e/ms7_type_moves.ac.test.ts`, nightly `app/e2e/nightly_type_move_crash.ac.test.ts`, benchmark `app/e2e/perf_type_move.ts`. Fixture `tests/fixtures/vaults/type-moves/` with its README, byte-exact, in its own commit before the tests.

### 14.8a Build notes (4E-1, contract choices, no owner decision)

- **Target stem.** A moved note keeps its stem unless a note in the target folder already has it; then the vault-wide free stem (D-291). A stem the note already shared with a note elsewhere (an Obsidian duplicate) is left as it is, as D-291 leaves existing same-stem files (FR-STO-01 AC-8: `Knihy/Sešit.md` → `Četba/Sešit.md` while `Quick Notes/Sešit.md` exists).
- **Alias on a move.** A moved note whose stem got a ` (2)` suffix is linked as `[[Sešit (2)|Sešit]]` (FR-STO-04 AC-9); a same-folder rename keeps 4C's rule (no alias for the suffix alone, FR-FMT-08 AC-10).
- **Progress of a folder move** counts the notes it moves (`Moving <plural> · <done> of <n>`); its linking notes are written after them without moving the count.
- **The tidy job never moves Daily Note, Tag, Image or PDF objects** (board G: their paths carry meaning), nor objects without a written `type`.
- **`change-type`** is 4E's own text op (`type`, and `modified` unless `now` is null); the 5B `set-type` keeps writing `review` (D-826).
- **`Jobs::handle()` / `JobsRef`** is the weak handle the core's tidy scheduler (`tegg-core/src/tidy4e.rs`) starts jobs with; `Jobs::set_ui_ready()` is called by the shell when the UI's transform bridge is listening (D-819).
- **`type_move_plan` rows** carry `offered: { key, name }[]` (D-821); the dialog also accepts plain keys with `targetNames` (the L1 test's shape).
- **Exemptions** (D-839): `tidy-exempt.json` is `{ version: 1, ids: [...], paths: [...] }`; notes without an `id` are listed by NFC path. Any type change of a note, or a folder save of its type, takes it off the list. Undo of a folder save restores `folder:` and exempts nothing (D-840).
- **Interrupted** (§8) carries `kind` (`rename`, `type-move`) and `title`; the app picks `job.interrupted.typeMove` for a type move. Finish moves the note first and stops if it can't (D-433); the journal is rewritten when a taken name moves the target.
- **`TEGG_TEST_QUIET_MS`, `TEGG_TEST_TIDY`** are read only with `TEGG_TEST=1` or in a debug build. `TEGG_TEST_FOCUS_FOLDER` (D-831) focuses `Folder in the vault` after `route-ready:type-settings/…`.
- **While a type move runs** the note's editor takes no input (its text would carry the old frontmatter); a plan that fails shows `The type couldn't be changed. Nothing was written.` instead of an in-place change.

### 14.9 4E-2: delete property, delete type, widen-only retype (D-807, D-808, D-809, D-814, D-815)

Draft, 2026-10-28, before the 4E-2 red tests. ACs: `docs/acceptance/type-moves.md` part two (FR-TYP-04 AC-6…AC-10, FR-TYP-05 AC-6…AC-10, FR-TYP-03 AC-14) and "Both parts". Owner points AP-789, AP-790 accepted as D-841, D-842; red-test points AP-791…AP-802 as D-843…D-853.

**14.9.1 Ops and kinds.** `JobOp::ValueRemove { r#type, key }` and `JobOp::TypeDelete { r#type }` (§14.2; `TypeDeleteChoice` goes, D-809). Flags as §14.1: both `needsConfirm`, `backup`, undoable in memory, cancellable in `planning`, `confirm`, `backup`, `writing`. `JobError`: `UnknownType` (no definition), `SystemType` (a system type, FR-TYP-06 AC-1), `BuiltIn` (a built-in attribute, FR-TYP-06 AC-2), `UnknownProperty` (no item with that key). Backup labels (R99): `backups.label.valueRemove` `{ name }` → `Delete property <Name>`, `backups.label.typeDelete` `{ name }` → `Delete type <Name>`.

**14.9.2 `value-remove` planner and writes.**
- Files: every indexed object whose `type` matches `r#type` (D-239) and whose frontmatter has `key` with a non-empty value (D-814: `key:` with nothing, `""`, `[]` or `~` counts as empty and is not touched); never `_templates/` (D-814) or `.trash/`. `PlanCounts` gains `empty` (objects of the type with the key but no value): the dialog's `<m> have no value` (FR-TYP-04 AC-6).
- Each file gets one text op `remove-key { key }` (`@tegg/doc`, new; it removes any entry it is given, empty or not, and the planner never gives it an empty one, D-843; an entry whose anchor an alias uses stays and its note is skipped `readOnly` and listed, D-858): removes the frontmatter entry `key` with its value lines (block list items, block scalars, continuation lines), byte-exact elsewhere; full-line comments above it stay (D-814); NFD keys match by NFC; no `modified` change (a schema edit, FR-TYP-04 AC-5's rule). `unchanged` when the key is gone.
- The type file is written last, after every object file (skipped ones too, FR-TYP-04 AC-9): the item and its key in `preview` are removed as `type_patch` does today (`Host::remove_property(type, key)`, new, base-checked against the version read at planning). Its pre and post bytes are an undo row, as D-840's type-file row.
- An open note (`editor_open`) gets the op through its editor (D-386, FR-TYP-04 AC-10); tested at L4 only, since no note page is open on Type settings (D-841).
- **No values** (FR-TYP-04 AC-6's second case): the UI asks `type_usage(type)` first; with no value for `key` it shows the no-value dialog, and its `Delete property` is today's `type_patch` removal: no job, no zip. With values it starts the job, and the dialog reads its counts from `job_plan` once the job is in `confirm`. A count of 0 there (the values went meanwhile) shows the no-value dialog: its `Delete property` cancels the job and is the `type_patch` removal (QA 4E-2 m6). A dialog closed before its job is confirmed cancels the job (it never waits in `confirm`, holding the queue).

**14.9.3 `type-delete` planner and writes.**
- Objects: as FR-TYP-05 AC-2 (indexed objects whose `type` resolves to the key; templates and `.trash/` excluded). Templates: the files under `_templates/<Name>/`. `PlanCounts` gains `templates`.
- Order (D-809): every object with `Host::trash(path, base)`, after `JobPoint::AfterRead` for it right after its base check (D-848) (relative path kept, FR-STO-08 AC-5; a taken trash path gets ` (2)`), then, only when no object was skipped (D-815), the templates folder and `.tegg/types/<key>.yml` (definition last), as AC-1's empty-type delete does. A skipped object (changed, placeholder, conflict) keeps the type and templates; the report's `keptType: true` gives `1 object was not changed, so the type was kept.` with `Show` (FR-TYP-05 AC-9). Linking notes are not written: the index shows their links as trashed (6A).
- An object open in an editor is trashed like any external delete: its page shows the deleted state and keeps unsaved text (FR-SYN-03). The type-settings page that starts the job replaces the note page, so this is tested at L4 only (D-841).
- A type delete's skipped objects are listed with `Show` and without `Retry` (FR-TYP-05 AC-9). Redo trashes a file only while it has the bytes the job trashed; an undo finds a file or a folder at the original path `taken`.
- `type_delete(key, base)` (3D) stays for a type without objects (FR-TYP-05 AC-1, AC-5); with objects it answers `HasObjects { n }` and the UI starts the job instead.

**14.9.4 Undo, redo, cancel.**
- `value-remove` rows are byte rows (§7: pre bytes written where the file is still the post version, else skipped and listed). Rows written through an editor are undone with their pre bytes too, directly and base-checked: the reverse of `remove-key` is not an op, and, as with §14.3a's in-place rows, the open page takes the write as an external change.
- `type-delete` rows are trash rows (`before` → trashed path): undo is `Host::untrash(trashed, before)`, skipped `taken` (`SkipReason::Taken`, D-849) and listed when `before` exists again. The type file and templates come back first, then the objects. Redo trashes again with the same rules.
- Cancel during `writing` (boards D3, F2): the engine stops between files, reverses the rows written so far (as undo) and ends `cancelled`. A cancelled `value-remove` never writes the type file; a cancelled `type-delete` never trashes the definition (it is last). A failed job (`BackupFailed`, a write error on the type file) leaves the definition in place; one that fails after writing (the type file changed or gone since planning, the templates or definition not trashed) reverses its rows as Cancel does and ends `failed` with the vault as before (D-857).
- Commands (R100): `Undo delete property`, `Undo delete type` (`job.undo.valueRemove`, `job.undo.typeDelete`), always registered, running only while that kind is the last undoable job (D-830).

**14.9.5 Restoring an object brings its type back (D-815, FR-TYP-05 AC-10).** `Core::trash_restore(path)` of a note whose `type` key has no definition: when `.trash/.tegg/types/<key>.yml` exists (or ` (n)` copies of it: the highest `n` is the latest trashed), it is restored to `.tegg/types/<key>.yml` in the same call and listed in the returned `MovedDto`s; templates never. When a definition with that key exists, only the note is restored.

**14.9.6 IPC.** `value_remove_start(type, key) -> JobStartDto` and `type_delete_start(type) -> JobStartDto` (both stop in `confirm`; refusals of §14.9.1 come from `Jobs::start` and so from these calls, D-853). The dialogs read `job_plan`'s flat fields `files`, `empty` (new) and `templates` (`PlanCounts.templates` for a type delete) (D-850), then `job_confirm` / `job_cancel` as 4C. `JobReportDto` gains `keptType: bool`. A property delete's report lists its skips; the done status adds `· <k> not changed (changed meanwhile)` with `Show` (D-844). `type_misfits` and its DTO go (D-808).

**14.9.7 Widen-only `Type` menu (D-808, FR-TYP-03 AC-14).** `packages/schema` exports `widerTypes(t): AttrType[]` with board E2's table (Number, Checkbox, Date, Date-time, URL, Email, Select, Multi-select, Relation → Text; Text ↔ Long text; Select → Multi-select; Date → Date-time; Date range → none). The menu lists the current type and `widerTypes(current)`, with the footer `Only a more general type; values stay as written.`; choosing writes the item's `type:` line with `type_patch` as today (dropping `options`, `to`, `multiple` that no longer apply). Board E2's table lives in `tests/fixtures/types/widen.json`; `widerTypes` and the Rust `widens` (tegg-core, exported for the test) are each checked against it (D-847). The core doesn't refuse a narrowing write (D-808 hides it in the menu; hand-edited type files stay valid).

**14.9.8 UI and texts.** `DeletePropertyDialog` and `DeleteTypeDialog` (boards D, F; R99); the status texts `job.valueRemove.running` / `done` and `job.typeDelete.running` / `done` / `keptType`; the deleted-type route (`This type no longer exists.` / `<Name> was deleted. Its <n> objects are in the trash.` with `Undo` and `Open Trash`); the key description `The key can't be changed after creation.` (D-806, D-846); the count clauses dropped at 0 (D-845). The approved AC-test changes are applied with trailers: types.md FR-TYP-03 AC-4 (D-806), FR-TYP-04 AC-4 (D-807), FR-TYP-03 AC-11 (D-808), FR-TYP-05 AC-3 (D-809). Fake core: `value_remove_start`, `type_delete_start`, their plans, cancel and undo over its files with the real `@tegg/doc`; `skipOnWrite(path)` also skips a type delete's trash move of that path (D-852). Trash view: a deleted type's objects stay one row each (ms6-trash-media §1.2, D-851).

**14.9.9 Test layout.** L1 `packages/doc/test/value_remove.ac.test.ts` (`remove-key` bytes), `packages/schema/test/widen.ac.test.ts`; L2: `remove-key` joins FR-FMT-07 AC-26's property test; L4 `crates/tegg-jobs/tests/ac_value_remove.rs`, `ac_type_delete.rs`, `crates/tegg-core/tests/ac_trash_restore_type.rs`; L5 `app/webkit/type_deletes.ac.test.ts`; L6: one run of FR-TYP-05 AC-7 in `app/e2e/ms7_type_moves.ac.test.ts`. Fixture: `tests/fixtures/vaults/type-moves/` as it is (Duna's `poznámka` with its `# od koho` comment, Bez autora's empty line, `isbn` without values, three Schůzky and `_templates/Schůzka/`); any addition goes in its own commit before the tests.

## 15. The review state follows the type (D-3338…D-3342)

ACs: types.md FR-TYP-12 AC-5…AC-11; type-moves.md FR-STO-04 AC-15…AC-17, FR-INB-02 AC-21.

**15.1 Op and kind.** `JobOp::ReviewSwitch { r#type: String, on: bool }`, `JobKind::ReviewSwitch` (`review-switch`); flags as `ValueRemove` (§14.9.1): `needs_confirm`, `backup`, `undoable`, cancellable in `planning`, `confirm`, `backup`, `writing`. `Jobs::start` refuses with `JobError::UnknownType` (no definition) and the new `JobError::ReviewLocked` (IPC kind `ReviewLocked`); a type file that can't be patched gives `JobError::Core` as `ValueRemove` does. `JobPlan.files` has the objects only, never the type file; `counts.files` is the dialog's count. Backup label `backups.label.reviewOn` / `backups.label.reviewOff` with `{ plural }`. With no object to change the confirmed job makes no zip.

**15.2 Text op.** `TextOp::PutReview { value: String }`, JSON `{ "op": "put-review", "value": "reviewed" | "unreviewed" }` (`@tegg/doc`): sets the `review` entry to the value, in place or appended as the last entry (D-562), and nothing else (no `modified`). Quotes and a comment on the entry's line stay. `unchanged` when the value is already that, or the text has no or invalid frontmatter. An entry whose anchor an alias uses stays as written, as in `remove-key` (listed `readOnly`). The off side uses `remove-key { key: "review" }` (§14.9.2).

**15.3 Planner and writes.** Objects: as §14.9.2 (indexed objects of the type, no `_templates/`, no `.trash/`). On: those with valid frontmatter whose `review` isn't exactly `reviewed` (trimmed), one `put-review { value: "reviewed" }` each. Off: those with a `review` entry, whatever its value, one `remove-key` each. Both plan nothing when the type file already has the state asked for (AC-11). Writing, skips, open editors, undo rows, cancel and failure are §14.9.2 and §14.9.4's, with the type file last through `Host::set_review(type, on, base) -> Result<FileVersion, WriteError>` (new; default body refuses; a system type without a file gets the built-in text with the one difference, as `remove_property`). An object that can't be read is skipped with its reason (`placeholder`, `io`); `retry` gives it the job's op (D-3451). After `confirm` the objects are listed once more: new ones join the plan, planned ones keep the version they were planned at (D-3452). `Host::online_only_of(type)` adds the online-only notes of the type's folder that aren't in the index. `PlanCounts.skipped` (`JobPlanDto.skipped`) is their number: with `files == 0` and `skipped > 0` the app confirms the job without a dialog. A retried note gets an undo row. An `io` error also fails the backup, so with other objects to change the job ends `BackupFailed` with nothing written.

**15.4 Type moves.** `Host::reviews(type) -> bool` (new; default `false`): the type's workflow is on or locked. `plan_type_move` adds, after `change-type` and before `keep-targets`: target without the workflow → `remove-key { key: "review" }` when the note has the entry (no `set-review`, also with `review: true`); target with it → with `review: true` (Inbox convert) `set-review reviewed` as today; else `put-review { value: "unreviewed" }` when the source type has no workflow or the note's `review` isn't exactly `reviewed` or `unreviewed` (trimmed). Templates as before. The IPC `type_move` is unchanged.

A note saved through its editor also holds text typed since its last save: for this job and property value removal, its undo row's `pre` is the saved text with only the job's entry taken back, so Undo, Cancel and a reversed job keep that text (NFR-REL-02). The entry goes back between two whole entries and the result is used only if its header reads as the saved one with that entry restored; otherwise the note stays as saved and is listed as skipped. `retry` of a skipped note answers `Skipped(Changed)` when the workflow of the note's type is no longer what the job set.

**15.5 IPC and UI.** `review_switch_start(type, on) -> JobStartDto` (stops in `confirm`; desktop only, listed with the other bulk commands the phone refuses). The switch starts the job and reads `job_plan`: `files > 0` opens the dialog; `files == 0` cancels the job and sends today's `type_patch [{ op: 'review', on }]`. Texts (AC-7, AC-8): `reviewSwitch.*`, `job.reviewSwitch.*`, `backups.label.reviewOn` / `reviewOff`; palette command `job.undo.reviewSwitch` `Undo review workflow change` (as §14.9.4's). Fake core: `review_switch_start` with its plan (`plan_review_switch`), and the type move's review rule of §15.4.

## 16. Review on Quick Notes and Daily Notes, and the one-off backfill (D-3462…D-3465, D-3477…D-3480)

ACs: types.md FR-TYP-12 AC-12…AC-18; inbox.md FR-INB-01 AC-19…AC-22. Membership, capture and the Inbox page: [ms5-capture.md](ms5-capture.md) §18; daily notes: [ms4-daily.md](ms4-daily.md) §14.

**16.1 Type files (`tegg-schema`).** `Review` becomes `{ Off, On }`: `Review::Locked`, `SchemaError::ReviewLocked`, `JobError::ReviewLocked` and the IPC kind `ReviewLocked` go (FR-TYP-12 AC-12). Reading: `review: true` → `On`; `review: locked` → `On` with the new `TypeFile.review_word_locked: bool` set (D-3462); anything else `Off`. Opening or reading writes nothing. A `patch` that writes the file (any op that changes something) rewrites a `locked` line in place: to `review: true`, or `review: false` for `SetReview(false)`; a patch that changes nothing writes nothing (FR-TYP-12 AC-14). `SetReview` is accepted for every type. `TypeDto.review` / `packages/schema` `review` and `CaptureTypeDto.review` become `'off' | 'on'`. The built-in texts (`builtin`, from `tests/fixtures/vaults/new-empty/.tegg/types/`) and `crates/tegg-vault/src/new_vault.rs` write `review: true` for `quick-note` and `daily-note` (FR-TYP-12 AC-18; fixture change with a `Fixture-Change` trailer).

**16.2 The switch (§15 for Quick Note and Daily Note).** `review_switch_start(type, on)` no longer refuses `quick-note` / `daily-note`; §15.1…§15.4 apply unchanged (dialog counts, `put-review { value: "reviewed" }` / `remove-key { key: "review" }`, backup, Undo, skips). Virtual Daily Notes have no file and are never planned. `Host::reviews(type)` is `review == On`. On the phone the job is still refused (D-2007). Type settings (`pages/TypeSettingsPage.tsx`): the switch is enabled for both types; `ts.reviewLocked` goes.

**16.3 Kind `review-backfill` (D-3464).** `JobOp::ReviewBackfill`, `JobKind::ReviewBackfill` (`review-backfill`); flags `needs_confirm: false`, `backup: true` (only when the plan has files; no files → no zip, D-3478), `undoable: false`, cancellable in `planning` and `backup`. Backup label `backups.label.reviewBackfill` `Give Quick Notes and Daily Notes a review state` (D-3477). Planner: indexed objects of `quick-note` and of `daily-note` whose type has `Review::On` (read now; `locked` counts), outside `_templates/` and `.trash/`, with valid UTF-8 and valid YAML frontmatter, whose `review` value isn't exactly the string `reviewed` or `unreviewed` (YAML-decoded, trimmed, NFC: `"reviewed"` and `'unreviewed'` count, `Unreviewed`, `true`, `[reviewed]`, empty and missing don't); one `put-review { value: "unreviewed" }` each (§15.2: in place or appended last, no `modified`). Other types are never planned. Placeholders: `Host::online_only_of(type)` for both types, skipped `placeholder` with `Retry` (D-3479). Writes, base versions, skips (`changed`), open editors (D-386) and temp files are §14.9.2's; no journal (a killed run is redone at the next open, which finds the files already written valid).

**16.4 When it runs (core `review_backfill.rs`, new).** `Core::review_backfill_start_while(wanted: &dyn Fn() -> bool) -> Result<Option<JobId>, CoreError>`: `None` when `bulk_jobs` is false (the phone, D-3480) or the done mark is set; otherwise waits for the index to be idle and the transformer ready (as `convert_check_while`), then starts the job. The core sets the mark when that job ends `done` with no skipped file (D-3479); a `cancelled`, `failed` or killed run, or one with skips, leaves it unset, so the next open runs again. A `job_retry` of a skipped file doesn't set it (the next open finds nothing and does).

- **The mark** (FR-STO-07): `<vault.local_dir()>/review-backfill.json`, bytes `{"version":1,"done":true}`, never in the vault. Because a deleted or rebuilt index is a fresh start (FR-INB-01 AC-21), the core removes this file when it creates a new `index.sqlite` (none at open, or a reset). `Core::review_backfill_done() -> bool` reads it (tests and the shell).
- **IPC:** `review_backfill_start() -> { jobId: number | null }` (desktop and phone; on the phone always `null`). The main window calls it once per vault open, after `vault_open` / `vault_current` and the convert check. With `TEGG_TEST=1` it returns `null` unless `TEGG_TEST_BACKFILL=1` (as `TEGG_TEST_CONVERT_ASK`, D-3230), so real-app tests on older fixtures aren't written; release builds never read these.
- **Status (D-3477):** on the final `job:progress` of a `review-backfill` job with `written > 0`, a non-modal status `job.reviewBackfill.done` `Marked {count} notes Unreviewed so they stay in the Inbox` (plural forms) with `Show`; with skips, ` · {skipped} not changed` is added and the skip list with `Retry` follows FR-TYP-12 AC-9 (what `Show` opens: ms5-capture §18 D-3492). No Undo; no status when nothing was written (D-3478).
- **Fake core** (`app/ui/test/fake-jobs.ts`, `fake-inbox.ts`): `review_backfill_start` runs §16.3's plan on the fake vault and records the call; the mark is a per-vault flag, set by default, cleared by the hook `__TEGG_TEST__.reviewBackfill({ done: false })` before the vault opens (inbox.md's test convention).
- Tests: `crates/tegg-jobs/tests/ac_review_backfill.rs` (plan, writes, skips, kill via D-344's wrapper), `crates/tegg-core/tests/ac_review_backfill_mark.rs` (mark, reopen, index deletion, phone), `crates/tegg-jobs/tests/ac_review_switch.rs` changed for AC-12 (`AC-Test-Change` trailer), L6 steps in `app/e2e/ms5_inbox.ac.test.ts`.
