# Acceptance Criteria: QA Infrastructure & Spike QA Exit Criteria

See [README](README.md) for conventions. The rules referenced here (`TS-xx`) are defined in [`docs/test-strategy.md`](../test-strategy.md); decisions D-59…D-63 are in the BRD. Test names use the rule ID, e.g. `ts_i_ac1_modifying_ac_test_needs_trailer`. The exact interface (commands, config, file formats) is `tools/qa/CONTRACT.md`.

---

## Tooling (built before product code)

### TS-VERIFY `./verify` entry point (D-60)

- **AC-1** `./verify commit|push|nightly|milestone|release` runs the gate defined in test-strategy §8.1 and exits non-zero if any step fails.
- **AC-2** Each run writes a summary to `.verify/` (git-ignored): steps, results, durations, property-test seeds and the tree hash of the checked commit.
- **AC-3** `./verify push` runs in a fresh `git worktree` of the commit being pushed, so uncommitted files can't make it pass.
- **AC-4** `./verify push` completes in < 10 minutes on the reference machine for the current repo; if it doesn't, the slowest steps are listed.
- **AC-5** Steps carry an optional `lane` (D-609). In the push, nightly, milestone and release gates, steps of different lanes run concurrently and the steps of one lane run one after another in config order; the summary keeps config order with each step's own duration; a step's output is printed as one contiguous block; every step of every lane still runs after a step fails; `--lanes 1` or `VERIFY_LANES=1` runs every step in config order and any other value exits 2; the commit gate ignores lanes.
- **AC-6** A push step whose declared `inputs` (D-611) are unchanged since a recorded pass of that step is reported `skipped` with the reused run named and its JUnit reports carried over; a changed input, a changed command, a changed `package-lock.json` under the step's directory, a missing `inputs` declaration, `--all` and the nightly, milestone and release gates always run it; a failed step is never recorded; a malformed memo file counts as empty; `./verify check-red` never reads or writes the memo.
- **AC-7** `./verify merge [--base <rev>]` (D-612) exits 1 without running a gate when `<rev>` (default `origin/main`, else `main`) is not an ancestor of `HEAD`, naming the base to merge first; otherwise it runs the push gate on `HEAD` (recording `.verify/last-pass` on success), writes the review context (`.verify/review/`), prints `READY` with the tree hash or `NOT READY`, and exits with the gate's result.
- **AC-8** One gate at a time on the machine (D-1330, CONTRACT §3.5). `push`, `nightly`, `milestone`, `release`, `merge`, `check-red`, and `hook pre-push` when it runs the push gate, wait while another process holds the machine-wide gate lock, print a `waiting for` line naming the owner's command and checkout, and start once the lock is free; `commit`, a run with `VERIFY_GATE_LOCK_HELD` set and the app's Playwright `globalSetup` inside a gate don't wait; usage errors exit 2 without waiting for the lock; the lock appears together with its owner record in one atomic step; the owner releases it when it exits, also on SIGINT and SIGTERM, and only after its step processes have ended (it passes the signal on to them); a lock without a readable owner record, whose owner process is gone, or whose recorded boot time or owner start time doesn't match the running system is stale and taken over; if the lock folder can't be created, the command warns on stderr and runs without the lock.
- **AC-9** One record of passes for every checkout (D-1831, CONTRACT §1.2). The step memo and the trees that passed `./verify push` are also kept in the repository's shared state folder (`<git common dir>/tegg-verify/`), which the main checkout and all its worktrees share: a push step that passed in one worktree is reported `skipped` in another worktree whose inputs are the same, with that run named and its JUnit reports carried over while they still exist; the `pre-push` hook and the Claude Code hook let a tree through that passed `./verify push` in any worktree of the repository; the checkout's own `.verify/step-memo.json` and `.verify/last-pass` are still written and still count; a step that fails in one checkout is no longer skipped in any other until it passes again; a missing or malformed shared file counts as empty and never fails a gate; an explicit `--range` records no passed tree.
- **AC-10** Step timeout (D-1832, CONTRACT §3.2.4). A step with `timeout` (seconds) that is still running after that time in a push, nightly, milestone or release gate is stopped together with every process it started, is reported `fail` with `timedOut: true` in the summary and a line containing `timed out` and the step's id on stdout, and the gate goes on with the lane's next step; a step that ends in time isn't affected; a step without `timeout` has no limit; a `timeout` that isn't a positive number exits 2.
- **AC-11** Flaky tests are reported and counted (D-1833, CONTRACT §3.6). A step may write `$VERIFY_RESULTS/<name>.flaky.json`, the tests that failed and then passed on a retry. A tree gate prints one line containing `flaky` per such test, lists them in the summary's `flaky`, and records each in the shared flaky list with the git object id of its test file. The `flaky` check of every tree gate fails for a test recorded two or more times with the test file as it is in the checked commit, naming the file and the test; a changed test file (a fix, or a quarantine tag) clears its records for that commit; `./verify flaky` lists the records and `./verify flaky --clear <file>` removes a file's records; a malformed flaky file or list never fails a gate by itself.
- **AC-12** Only the failed or changed test files run again (D-1834, CONTRACT §3.2.5). A push step with `testFiles` and `inputs` whose only input changes since its last recorded run are test files runs with `{files}` set to those test files plus the test files that failed in that run, and is reported `pass` or `fail` with `partial` in the summary and a line containing `partial` on stdout; a deleted test file is left out; when nothing is left to run the step passes without running; any other changed input, a failed full run without a readable JUnit report or whose report names no failed test file, a timed-out run, a changed command, an unknown recorded commit, `--all` and the nightly, milestone and release gates run the step in full with `{files}` empty; a passing partial run counts as a pass for the step memo.
- **AC-13** One small WebKit run may go beside a gate (D-3587, CONTRACT §3.5.1). A WebKit run outside a gate is small if it has at most 2 workers, loads the built bundle, and its arguments name one to three existing test files of `app/webkit/` and otherwise hold only the options the contract lists. A small run doesn't take the gate lock: it starts while a `push`, `merge`, `check-red`, `hook pre-push` or larger WebKit run holds it, and such a command starts while a small run goes on. Only one small run goes at a time: a second one prints a `waiting for` line and starts when the first ends or its lock is stale. A small run waits while a `nightly`, `milestone` or `release` gate holds the gate lock; such a gate doesn't wait for a small run that goes on. A run that isn't small, or whose arguments aren't understood, waits for the gate lock as in AC-8, and its `waiting for` line says how to start a small run.

### TS-HOOKS Git and Claude Code hooks (D-60)

- **AC-1** `pre-commit` runs `./verify commit`; `pre-push` runs `./verify push` unless `.verify/last-pass` matches the exact tree hash being pushed.
- **AC-2** Project Claude Code settings block `git push` and `gh pr merge` until `./verify push` passed for the current tree.
- **AC-3** Claude Code permissions deny `git commit --no-verify` and `git push --no-verify`.
- **AC-4** A one-time `./verify install` sets up the git hooks; `./verify` warns if they are missing.

### TS-P Privacy guardrails (D-50, D-62)

- **AC-1** `pre-commit` rejects a staged path under `test exports/`, a `.zip` outside `tests/fixtures/`, and a file > 2 MiB outside `tests/fixtures/` (D-2075).
- **AC-2** Claude Code permissions deny reading and editing `test exports/`.
- **AC-3** The real-export test's own test asserts that its output contains only counts, file indexes and IDs (numbers-only format), never titles or content.

### TS-I Independence controls (D-61)

- **AC-1** A `commit-msg` hook rejects a commit that modifies or deletes an existing AC test file (`*.ac.test.ts`, `tests/ac_*.rs`) unless the message has one of two trailers (D-3496): `AC-Test-Change: <reason>; behaviour-unchanged`, when the BRD and the designs stay as they are, or `AC-Test-Change: <reason>; approved-by: owner`, when the change follows a change of the BRD or a design that the owner approved. The push gate checks the same for every commit in its range. Adding new AC test files needs no trailer.
- **AC-2** `./verify check-red <commit>` checks out the given commit, runs the AC tests added in it and passes only if they fail with assertion failures (not compile errors or missing fixtures).
- **AC-3** `.claude/agents/` defines the roles AC author, Test author, QA reviewer and Explorer (test-strategy §6.1); the Test author's and Explorer's instructions forbid reading the implementation under test and the real exports respectively; the QA reviewer has read-only tools.
- **AC-4** The Rust AC runner (`tools/qa/src/cargo-junit.ts`, D-610) runs all given AC files of one package in a single `cargo test` invocation, attributes libtest's output to each file (falling back to one invocation per file when it cannot; text a test prints without a line break before cargo's next `Running tests/…` line is no reason to fall back, D-3586), and still writes one JUnit suite per file with the AssertionError rule of CONTRACT §5.2; `--threads N` sets the test threads (default 1) and `--serial <file>` runs that file alone with one thread.
- **AC-5** A commit that changes an existing AC test file under `behaviour-unchanged` and also changes `docs/Business Requirements.md` is rejected by the `commit-msg` hook and by the push gate: a change of the BRD needs `approved-by: owner`. A merge commit is exempt: resolving clashes in both files, such as decision numbers, changes neither side's decisions (D-3496).
- **AC-6** `./verify review-prep` lists in `.verify/review/context.md`, under `## AC test changes without owner approval`, every commit of the branch that changes an existing AC test file under `behaviour-unchanged`, with its reason and files, so the QA reviewer can check each one against its AC; `None.` when there are none (D-3496).
- **AC-8** A passing `./verify check-red <commit>` is recorded for every checkout of the repository (D-3586, CONTRACT §5.2.1): the push gate's `red-first` check, in this checkout or another worktree, doesn't run that commit's tests again. A failing one is never recorded, a changed `acRunners` or `acTestPatterns` configuration makes the commit run again, and `check-red` itself always runs the tests.
- **AC-9** `check-red` runs a runner with `batch: true` once for all its added files and still judges each file (D-3586, CONTRACT §5.2): a file with a passing testcase fails the check by its name; when the report can't be split by file, or a file has no testcase in it, the runner runs once per file and the verdict is that of those runs. A `batch` that isn't a boolean exits 2.
- **AC-10** `check-red`, alone and inside the push gate, runs in the gates' stable worktree path and with the gates' Cargo cache (`CARGO_TARGET_DIR`, CONTRACT §3.2.1), from the commit's own files only (D-3586).
- **AC-11** The app's Playwright configuration retries a failed test once in a gate and not under `check-red` (`VERIFY_GATE=check-red`), where every test is meant to fail (D-3586).

### TS-COV AC coverage report (test-strategy §7)

- **AC-1** `./verify coverage` lists every `<REQ-ID>/AC-n` in `docs/acceptance/*.md` and every test named after one (TS and Rust), and writes `qa/coverage/ac-matrix.md`.
- **AC-2** The report lists ACs without a test, tests pointing at ACs that don't exist, and `[manual]` ACs with their latest session or checklist record.
- **AC-3** `./verify milestone` fails if any AC of the milestone's requirements (BRD §11.2) has no passing test or, for `[manual]` ACs, no record for the current milestone.
- **AC-4** An AC marked with a milestone right after its label (`- **AC-2** [MS2] …`, also combined with `[manual]` in either order) is checked by `./verify milestone --milestone MS2`, even though its requirement belongs to another milestone. At its requirement's own milestone it doesn't fail the `milestone-acs` check; instead it is listed in a separate, always passing check `milestone-deferred` as `<AC-ID>: verified at MS2` (D-94). `./verify release` checks every AC regardless of markers. The coverage report shows the marker in its Kind column (`auto (MS2)`, `manual (MS2)`).
- **AC-5** A requirement whose ACs are all deferred still counts as having acceptance criteria. A marker naming a milestone that isn't in the BRD §11.2 table fails the `milestone-acs` check of the requirement's milestone with `<AC-ID>: unknown milestone MSn`.
- **AC-6** **Every real-app AC has a real-app test (D-382).** An AC whose layer marker (the italic parenthesis at the end of its line) names `L6`, alone or with other layers (`L6`, `L5; L6 once`, `L6 benchmark`, …), and that is referenced by any test source must also be referenced by a test source under a configured real-app test directory (`app/e2e/`). `./verify push` fails the `l6-coverage` check otherwise, listing `<AC-ID>: no real-app test in app/e2e/`; an L6 AC with no test anywhere yet (a deferred `[MS8]` benchmark) doesn't fail it. The coverage report lists these ACs under `## Real-app ACs without an L6 test`.
- **AC-7** `.claude/agents/test-reviewer.md` defines the Test reviewer (test-strategy §6.1, TS-I8): frontmatter with `name: test-reviewer` and a `description:`, `tools: Read, Grep, Glob` (read-only), and a body that forbids reading the implementation of the feature under test (D-3497).

### TS-LINT Test lint (D-3497)

- **AC-1** The push gate's `test-lint` check fails for every line that a non-merge commit in its range adds to a file matching `testLint` (`qa.config.json`) and that waits a fixed time (`sleep(`, `waitForTimeout(`, or `new Promise` around `setTimeout(` on one line), naming the commit, file and line, unless that line or the line just above it in the file carries `// fixed-wait: <reason>` with a reason. Lines the commit doesn't add, comment lines, and renamed files without other changes don't count.
- **AC-2** The same check fails for an added line with `.only(`, or with `.skip(` whose first argument is a string or that has no argument (a skipped test or suite); `test.skip(<condition>, <reason>)` passes. No marker exempts these.
- **AC-3** `./verify commit` runs the same check on the staged lines and fails the commit gate with the file and line.
- **AC-4** When `testLint` is omitted or empty, neither gate runs the check, and it is not listed in the summary.

### TS-REPEAT Changed tests run again (D-3498)

- **AC-1** In `./verify push`, a step with `changedTests: true` gets as `{files}` the files matching its `testFiles` that were added or modified between the range's base and the checked commit, and also between the checked commit's merge-base with `origin/main` (or `main`) and the checked commit, and are in its tree, relative to the step's `dir`; files deleted, changed only on the base's side of a merge, or changed only by main (after a merge of main into a pushed branch, whose range starts at its last pushed commit) are not given. Before it runs, the gate prints `- <id>: <n> changed test file(s)`, and its summary entry has `changed: { "files": [<repository-relative paths>] }`.
- **AC-2** When no such file exists (an empty range, or a range that changes no test file), the step doesn't run: its result is `skipped` with the line `- <id>: skipped (no changed test file)`. The nightly, milestone and release gates never run it, with the line `- <id>: skipped (push gate only)`.
- **AC-3** A failing run of the step fails the gate. The step memo still skips it when its `inputs` are unchanged since a pass; partial runs (`step-runs.json`) don't apply to it and aren't recorded for it.
- **AC-4** `qa.config.json`: `changedTests` must be `true` or `false`, and `true` needs `testFiles` and `level: "push"`; otherwise `verify` exits 2 naming the step. The repository's config has a push-level step that runs the changed WebKit test files three times with no retry (`--repeat-each 3 --retries 0`).

### TS-L6N Names real-app tests look for (D-3498)

- **AC-1** The push gate's `l6-names` check reads every line that a non-merge commit in its range adds to a file matching `l6Names.files`, and in each such line every name a locator gives as a string literal: an argument of a call named in `l6Names.calls`; the quoted value after `label`, `title` or `value` and `==`, `BEGINSWITH`, `ENDSWITH`, `CONTAINS` or `LIKE` (an XCTest predicate); after `@label=` or `@title=` (XPath); and after `aria-label=`, `^=`, `*=` or `$=` (a CSS selector). It fails for each name that the app's known texts don't hold, naming the commit, file, line and name, unless the checked commit's file no longer has that line (a later commit fixed or removed it) or has it with a `// l6-name:` marker on it or just above it.
- **AC-2** Known texts are the string literals of the source files named in `l6Names.texts` (`.ts`, `.tsx`, `.rs`, with `{placeholder}` matching any text), the contents and file names of every other file under those paths (the fixture vaults), the other string literals of the same test file that hold no locator, and `l6Names.system` (the macOS menu and panel names). Names are compared case-insensitively after Unicode NFC, without the pseudo-locale's `⟦ ⟧`.
- **AC-3** A whole name (`==`, `@label=`, `aria-label=`, a call marked `whole`) is known when it equals a known literal, matches a template with at least 3 other characters (not counting white space), fills a template that has at least one character outside its placeholders other than white space with texts that are themselves known or numbers (`Quick Note: <a fixture title>`), or one level deeper with texts that each fill any template that way (`<name>, <count> <plural>`: `{name}, {count}` filled with `{count} {plural}`), or occurs in a fixture file or a same-file literal. A part (`BEGINSWITH`, `ENDSWITH`, `CONTAINS`, `LIKE`, `^=`, `*=`, `$=`, a call marked `part`, each literal part of a template literal with `${…}`) is known when it occurs in any known text or holds a match of a template with at least 3 other characters (not counting white space). Parts shorter than 3 characters, names built only from variables, and lines or lines just below a `// l6-name: <reason>` comment are not checked.
- **AC-4** When `l6Names` is omitted, the check isn't run and isn't listed. `l6Names` must be an object with non-empty `files` and `texts`, a `calls` object of `whole`/`part` and `system` strings; otherwise `verify` exits 2 (a `texts` path missing from the tree is ignored). The repository's config lists `app/e2e/` and `app/e2e-android/` test files, the UI catalog, the Rust sources and the fixture vaults.

### TS-D4 Fixture integrity

- **AC-1** `./verify push` fails if a file under `tests/fixtures/` changed its hash without a `Fixture-Change:` trailer in the commit that changed it.

### TS-G2 Nightly gate (D-62)

- **AC-1** A `launchd` agent runs `./verify nightly` once a night under `caffeinate`; a run skipped because the Mac was off runs at the next wake.
- **AC-2** Failures of the nightly run are written to `qa/nightly/<date>.md` and shown by `./verify` the next time it runs.

---

## Spike QA exit criteria (test-strategy §10.1)

*Historical (D-1369): every spike has passed or been closed, and the spike code was removed (D-1366). The criteria below are kept as a record; their tests are in commit `75b3382`.*

### S2-QA Editor spike

- **AC-1** Every fixture in `tests/fixtures/format/roundtrip/` opened in the TipTap prototype, with one block edited through real ProseMirror transactions and saved, differs from the original only in that block's byte range (FR-FMT-07/AC-3).
- **AC-2** Editing a block containing `==highlight==`, `%%comment%%`, `$math$` or a block ID `^id` preserves those constructs byte-for-byte (S1 finding, implication 3).
- **AC-3** A Playwright test on **WebKit** with a fake core over mocked Tauri IPC runs one editor flow (open, type, save) and asserts the saved bytes.
- **AC-4** The typing-latency proxy (keydown → next animation frame after the DOM update) is compared with a high-speed screen recording or equivalent on a 5,000-word note, and the result is recorded in the spike findings.

### S3-QA Platform spike

- **AC-1** An Appium `mac2` test, with the main window closed, opens the capture window through each global hotkey (⌃⌥Space, ⌃⌥T) and through the menu bar icon, types text and saves; the file appears in the vault.
- **AC-2** The same suite performs at least one interaction inside the WKWebView (click a control, type text) and reads the result back; if this isn't possible, the limitation is recorded and test-strategy L6 is updated.
- **AC-3** The capture-window open time (hotkey → window visible with cursor in the text field) is measured over ≥ 20 runs and reported as p95.
- **AC-4** The `lsof` network monitor attached to the app's processes reports zero non-IPC sockets during the suite (NFR-SEC-01).
- **AC-5** [manual] The signed and notarized DMG installs and launches on the second Mac without Gatekeeper warnings.

### S4-QA Index spike

- **AC-1** `tools/gen-vault --seed <n>` generates the reference vault from `performance.md`; two runs with the same seed are byte-identical.
- **AC-2** `criterion` benchmarks exist for NFR-PERF-02, -03, -04, -07 and -08 against the reference vault.
- **AC-3** The benchmarks run on the reference machine both normally and with the slow profile; the measured ratio is used to confirm or change the 75% / 60% factors in D-59 and `performance.md`.
- **AC-4** The Rust extractor passes the conformance suite: for every round-trip fixture, its title, id, type, attributes, links and tags equal the committed `expected.json` generated from the TypeScript reference.
- **AC-5** A property test shows that the index rebuilt from scratch equals the incrementally updated index after random sequences of file creates, edits, renames and deletes.

### S5-QA Capacities dry-run spike

- **AC-1** `tests/fixtures/import/capacities/` has at least one synthetic fixture per BRD §15.1 finding C1–C19, with a README mapping finding → fixture.
- **AC-2** The dry-run report for each fixture is asserted (counts per type, unresolved links, dropped files, renamed attributes, losses).
- **AC-3** A reusable assertion checks "imported + reported = total" for objects, attachments and links (BRD §11.1) and is used by both the fixture tests and the real-export run.
- **AC-4** [manual] The owner runs the real-export dry-run; it reports 0 unreadable zip entries and imported + reported = total, with counts-only output (TS-P AC-3).
