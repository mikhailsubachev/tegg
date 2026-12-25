# Tegg

Local-first, object-based note-taking app for macOS (Apple Silicon). Anytype/Capacities-style typed objects and block editor, but every note is a plain Markdown file in a user-chosen vault folder, compatible with Obsidian. Single user ("me first"), possibly public later.

## Context budget (D-3345): read this first

The documents here are large: the BRD is about 270 KB, several acceptance and contract files are 100–400 KB, and table rows run to thousands of characters. Reading them whole fills the context before any work starts. So:

- **Never read a whole file** in `docs/` or `docs/archive/` with Read or `cat` (`docs/markdown-dialect.md`, `docs/adr/` and files under 30 KB are fine). Find the ID first, then read only that part:
  - a requirement: `grep -n "FR-TSK-04" "docs/Business Requirements.md" | cut -c1-300`
  - a decision: `grep -rn "^| D-1234 " "docs/Business Requirements.md" docs/archive/decisions/` (the file for D-1234 is `D-1000-1499.md`)
  - an AC: `grep -n "^### FR-TSK-04" docs/acceptance/*.md`, then Read with `offset` and `limit` for that section
  - a contract section: `grep -n "^## \|^### " docs/contracts/<file>.md`, then Read that section
  - a slice's files: `grep -n "Slice Q3" docs/archive/slices.md`
- Add `| cut -c1-300` to a grep over a table when you only need to locate rows; widen it for the one row you need.
- Read only what the task names. A bug fix needs the code, its test and the one AC; it doesn't need the plan, the feedback file, the decision history or other slices.
- To add a decision, a change-log row or an AC, edit at the end of the table (Edit works without reading the file; `tail -3` shows the last rows). Don't print the table.
- For a wide search ("where is X handled", "which ACs mention Y") use the `Explore` agent and keep only its answer.
- Keep command output short: `| tail -20` on builds and tests, `--stat` before a full `git diff`, a line range instead of a whole source file over 400 lines.

## Documents

- `docs/Business Requirements.md` (BRD): the source of truth for scope. Requirements are in §5–§9, each with an ID (`FR-TSK-04`, `NFR-PERF-03`, `AR-01`, …) and a priority (M/S/C/W); release phasing is in §11, open questions in §13.1, export findings in §15. §3 holds only the newest decisions (`D-xx`) and the change log only the newest versions; older rows are in `docs/archive/` and stay in force.
- `docs/archive/`: what a task rarely needs. `decisions/D-<from>-<to>.md` (older decisions, 500 numbers per file), `brd-changelog.md`, `resolved-questions.md`, `slices.md` (every built slice and feedback round with its ACs, contract, plan, decisions and red-test commits), `plans/` (plans of built slices), `previews/`. When the BRD's §3 passes about 300 rows, run `node tools/brd-archive.mjs` and commit the result on its own.
- `docs/acceptance/`: acceptance criteria (`<REQ-ID>/AC-n`), one file per area; they describe the built app too, so they are not archived. A requirement is done only when its ACs pass as automated tests named after them (e.g. `fr_fmt_11_ac2_…`). Write ACs for a slice's requirements before implementing it. Gaps found while writing ACs go to the owner as AP-n points, then into the BRD as decisions. Duplicate AC IDs fail the push gate's `ac-ids` check (D-2427).
- `docs/contracts/`: the interfaces between the core and the UI, one file per area, named in the slice's entry in `docs/archive/slices.md`.
- `docs/plans/`: plans of work in progress, `open-items.md`, and `android-mvp-plan.md` (the Android track). `docs/feedback/`: the owner's feedback per release. `qa/reviews/`: QA review reports.
- `docs/test-strategy.md`: test layers, Claude QA roles, local gates, performance reference (rules `TS-xx`). `docs/architecture.md` and `docs/adr/`: the architecture and its decisions. `docs/markdown-dialect.md`: the file format. `docs/initial requirements.md`: the owner's original brief, historical; do not edit.
- Reference requirement IDs in commit messages, PR descriptions, issues, test names and code comments where a rule comes from the BRD.
- If an implementation needs a decision the BRD doesn't cover, or contradicts it, stop and ask. Don't silently decide. Propose an update to the BRD (new `D-xx` or `OQ-xx`) instead.

## Status

The Mac app and the Android APK are built and released; the latest release is in `git tag -l 'v*' | sort -V | tail -1`. Work comes as slices and feedback rounds: plan (owner decisions) → ACs → contract → red tests by the `test-author` agent → build → QA review → release.

- **Don't add slice history to this file.** When a slice is released, add one entry for it to `docs/archive/slices.md` and move its plan to `docs/archive/plans/`. This section names only work in progress, in one line each.
- In progress: see `docs/plans/` and the open pull requests. Open items carried over from the old status (as of 2026-12-18, not re-checked): the Android real-app (LA) runs for slices AND-5a and AND-6 are not yet done; the quarantined tests are a task of their own (D-2795).
- Releases (D-1514, D-1512): the owner's build installs as `Tegg.app` (bundle `app.tegg.preview`, Application Support `Tegg Preview` kept), versioned `MAJOR.MINOR.PATCH` (features raise MINOR, fixes PATCH), built by `cd app && npm run app:release -- <version>`; the sidebar shows `v<version>`, other builds `dev`.
- Android is a sideloaded APK from the same Tauri project (`docs/plans/android-mvp-plan.md`; slices AND-0…AND-6 in `docs/archive/slices.md`).
- Spikes S1–S5 are closed; only their reports stay in `spikes/<name>/FINDINGS.md` (D-1366). Round-trip fixtures in `tests/fixtures/format/roundtrip/` are byte-exact: don't open and re-save them in an editor.

## Stack (confirmed, D-19)

- Tauri 2 (Rust core) + React + TypeScript UI
- Editor: TipTap / ProseMirror. **Not BlockNote** (lossy Markdown conversion).
- Markdown ↔ blocks: unified/remark (mdast) with custom plugins (wikilinks, embeds, callouts, block IDs, query blocks)
- Index: SQLite + FTS5 in the Rust core, stored outside the vault
- File watching: Rust `notify` crate
- Target: macOS 14+, arm64, direct-download notarized DMG

## Non-negotiable rules

1. **Files are the source of truth** (AR-01). The index is a disposable cache; deleting and rebuilding it must give the same state. Nothing needed to understand a note lives only in the index (NFR-POR-03).
2. **Round-trip safety** (FR-FMT-07). Opening and saving a file without edits must not change a single byte. Unknown Markdown, HTML and frontmatter keys are preserved. Only re-serialize what the user actually changed.
3. **Atomic writes only** (FR-SYN-02): write a temp file in the same folder, then rename. Never write a vault file in place.
4. **Minimal writes** (FR-SYN-06): don't touch files that didn't change, no timestamp churn. Every write is a sync upload and a possible conflict.
5. **Never silently overwrite external changes** (NFR-REL-02). Detect them, reload or show a merge.
6. **Restore point before every bulk or destructive operation** (FR-HIS-04): schema renames, tag renames, imports, mass type changes.
7. **Obsidian compatibility** (D-05, NFR-POR-01): YAML frontmatter, standard links and images (D-3101; `[[wikilinks]]` stay readable and are kept), `![[embeds]]` of notes, callouts as quotes that start with `**Note: Title**` and mindmaps as a `**Mindmap**` line before a list (D-3102, D-3103; `> [!note]` and `> [!mindmap]` stay readable and are kept), `.trash/`. A Tegg vault must open in Obsidian without data loss.
8. **Dates without time are `YYYY-MM-DD`**, no time or timezone (FR-FMT-11). Date-times are ISO 8601 with offset.
9. **Unicode NFC** for file names and link targets, written and compared (FR-FMT-12). Content is often Czech; test with diacritics.
10. **File names** are sanitized titles, valid on macOS/Windows/iOS/Android, ≤ 200 UTF-8 bytes, forbidden characters replaced by a space (FR-FMT-08, NFR-POR-02, D-51, D-52). Duplicates get ` (2)` suffixes; links resolve by file/`id`, never by title alone (FR-LNK-14).
11. **No network calls**, no telemetry (NFR-SEC-01). The only allowed exception is opt-in update checks. No link-metadata fetching (D-43).
12. **Machine-local data** (index, cache, version history, window state) goes in `~/Library/Application Support/Tegg/`, never in the vault (FR-STO-07). Portable config goes in the vault under `.tegg/`.
13. **Core stays platform-neutral** (AR-03). Vault I/O, parsing, index, queries and sync adapters must not depend on desktop-only APIs; mobile reuses them later.

## Vault layout (FR-STO)

```
<vault>/
  Pages/ Tasks/ Quick Notes/ Daily/ Tags/ Images/ PDFs/ <Type plural>/   one folder per type
  _attachments/          the image and PDF files themselves
  _templates/<Type>/     templates (excluded from search/queries/graph)
  .tegg/vault.yml        vault settings
  .tegg/types/*.yml      type definitions (versioned schema, AR-07)
  .tegg/queries/*.yml    saved queries
  .tegg/graph.yml        graph filter presets (v1.0, D-906)
  .trash/                deleted objects
```

System types (D-22, D-42): Page, Task, Quick Note, Daily Note, Tag, Image, PDF. Every image and PDF is an object: a small `.md` in `Images/` or `PDFs/` with `file: "[[photo.png]]"`, while notes embed the file itself (`![photo](../_attachments/photo.png)`) so they still render in Obsidian (FR-ATT-07).

Reserved frontmatter keys (FR-TYP-15): `id, type, title, description, aliases, tags, created, modified, source, review, icon, cover, previous, file, import-id, captured`. `icon`/`cover` are preserved but not used: objects show their type's icon (D-217).

Deliberately **not** supported (don't add them): page hierarchy / `parent` (D-45), a separate scheduled task date (D-46), a Weblink type (D-43), nested tags (D-40), tag collections (D-48).

## Test data and privacy

- `test exports/` holds **real** Capacities and Notion exports with personal and work data. **Never commit it, never copy it into the repo, never quote its content** in code, tests, commits, issues or artifacts.
- Tests use **synthetic fixtures** in `tests/fixtures/`: small hand-written Capacities/Notion exports, each reproducing specific findings from BRD §15 (FR-IMP-23, D-50). No anonymizer.
- The **local-only real-export test** reads `test exports/` only if it exists and is skipped otherwise (CI). It may output counts and IDs only, never titles or content.
- Zips with non-ASCII names: `unzip` fails on them; use `ditto -x -k` on macOS for manual inspection, and a proper UTF-8 zip reader in code (FR-IMP-07).
- Extract exports only into a temporary directory, never inside the repo.
- The design board `CardSettings`, sections C and D, holds the owner's own project data by his exception to D-62: never copy it into tests, fixtures or code (D-2074, D-2171).

## Testing

- Every Markdown parser/serializer change needs round-trip tests (AR-06).
- Performance-sensitive code is checked against NFR-PERF targets on the 5,000-note generated vault, on the reference machine (owner's M2 Pro, tightened targets, D-59).
- **All testing is local** (D-60): `./verify [commit|push|nightly|milestone|release]` is the only entry point for gates; git hooks and Claude Code hooks run it. Never bypass hooks (`--no-verify` is denied).
- **Test-first, by a separate agent** (D-61): AC tests are written from the ACs and interfaces only, committed red before the implementation. AC test files are `*.ac.test.ts` (TS) and `tests/ac_*.rs` (Rust). Changing or deleting an existing AC test needs a commit trailer (D-3496, test-strategy §6.4): `AC-Test-Change: <reason>; behaviour-unchanged` when the BRD and the designs stay as they are (don't ask the owner, don't add a D-xx row), or `AC-Test-Change: <reason>; approved-by: owner` when the BRD or a design changes (ask first). If the test matches its AC, fix the app, not the test. New AC tests are reviewed by the `test-reviewer` agent before the red commit (TS-I8); added fixed waits in test files fail `test-lint` unless marked `// fixed-wait: <reason>` (D-3497). The push gate runs WebKit test files a branch changed three times more with no retry (`app-webkit-repeat`), and fails a name an added real-app test line looks for that the app's texts don't hold unless marked `// l6-name: <reason>` (`l6-names`, D-3498).
- Every bug fix starts with a failing regression test named `bug_<issue>_<req-id>_…`. Data-loss (T1) bugs stop feature work in the MVP (D-62).
- Every slice ships its real-app (L6) tests (D-382). In real-app tests the conversion question is off unless `TEGG_TEST_CONVERT_ASK=1` (D-3230).
- Claude never reads `test exports/` or the owner's real vault (D-62); exploratory sessions use synthetic or generated vaults only. The owner starts the real-export run.
- Spikes S1–S5: their code and commands were removed (D-1366, D-1368); the reports stay in `spikes/<name>/FINDINGS.md`, and the code is in commit `75b3382`. The signing script for the notarized DMG is `app/scripts/sign-notarize.sh` (D-1367). The reference vault: `cargo run --release --manifest-path tools/gen-vault/Cargo.toml -- --seed 1 --out <dir>` (3 GB with images; `--small-images` for index-only work).
- QA gates: `./verify install` once per clone (git hooks), then `./verify commit|push|nightly|milestone --milestone MSn|release`; `./verify push --all` ignores the step memo (D-611); `./verify merge` is the pre-merge flow (D-612); only one gate runs on the machine at a time, others wait for it (D-1330); a WebKit run of one to three files doesn't wait for a push gate, only for a nightly, milestone or release one: `cd app && npx playwright test webkit/<name>.ac.test.ts --workers 2` (D-3587, one such run at a time); gate passes are shared by all worktrees, `app-webkit` stops after 60 minutes, a failed WebKit test is retried once under a gate and counted (`./verify flaky` lists them; a test listed twice with an unchanged file fails the `flaky` check until it is fixed or quarantined), and when only WebKit test files changed the push gate runs just those and the ones that failed last time (D-1831…D-1834, `tools/qa/CONTRACT.md` §1.2, §3.2.4, §3.2.5, §3.6); the WebKit tests load a built bundle served from memory by `app/webkit/serve-built.ts` (add an app module a test imports in the page to its `EXPOSED` list; `TEGG_WEBKIT_DEV=1` runs them on the dev server outside a gate) with 6 workers in the gates, and the nightly gate runs them once more on the dev server for React's StrictMode (D-1880…D-1882); `./verify coverage` writes `qa/coverage/ac-matrix.md`; `./verify check-red <commit>`; `./verify review-prep` before running the `qa-reviewer` agent; `./verify clean` drops the gates' Cargo cache (`.verify/cargo-target`, D-343); `./verify help`. Interface: `tools/qa/CONTRACT.md`; config: `qa.config.json` (add a step there for every new package's tests). QA tool tests: `cd tools/qa && npm test`.
- Product commands: _to be added after scaffolding (run `/init` again then)._

## Working conventions

- UI text in English, all strings externalized for localization (NFR-OTH-02).
- Keyboard-first: every new action is reachable from the command palette (FR-UX-03).
- Light and dark themes with equal quality (FR-UX-05).
- Keep changes small and tied to one requirement or milestone; plan first for anything that touches the file format, sync or the index.
