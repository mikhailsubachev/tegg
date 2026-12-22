// TS-REPEAT AC-1…AC-4: changed tests run again (D-3498). Black box against tools/qa/CONTRACT.md §2 (`changedTests`),
// §3.2 (default range), §3.2.3 (step memo), §3.2.5 (for contrast: partial runs and `step-runs.json`), §3.2.6 and
// §3.4 (`changed` in the summary).
//
// The temp repo's step `opakovat` (dir `app`, `testFiles` = app/t/*.test.txt) runs a small logger kept outside the
// repo: it appends the arguments it was given (what `{files}` became) as one JSON array per run to a log, so a test
// sees exactly which files the gate passed and how the shell split them. A test file name with a space and Czech
// diacritics shows that every path is single-quoted and named as written (git's quotePath is on).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  REPO_ROOT, assertExit, commitAll, describe, findStep, git, lastSummary, makeRepo, readJsonFile,
  sharedDir, sq, tmpDir, verify, writeFiles, type Files, type RunResult,
} from './helpers.ts';

type Cleanup = { after: (fn: () => void) => void };

const ID = 'opakovat';
const DIR = 'app';
const TEST_FILES = '^app/t/[^/]+\\.test\\.txt$';

const A = 'app/t/a.test.txt';
const B = 'app/t/b.test.txt';
const C = 'app/t/c.test.txt';
const TRIP = 'app/t/dva výlety.test.txt';
const NOTES = 'app/t/poznámky.txt';
const LIB = 'app/lib/pomocník.txt';

const LOGGER = `import fs from 'node:fs';
const [log, ...given] = process.argv.slice(2);
fs.appendFileSync(log, JSON.stringify(given) + '\\n');
`;

type Fixture = { repo: string; ctl: string; log: string };

type FixtureOptions = {
  /** Extra fields of the step (e.g. `inputs`), or overrides. */
  step?: Record<string, unknown>;
};

function stepRun(ctl: string, log: string): string {
  return `node ${sq(path.join(ctl, 'log.mjs'))} ${sq(log)} {files}; test ! -e ${sq(path.join(ctl, 'fail'))}`;
}

/** A temp repo on `main` with three test files, a non-test file and a library file under `app/`. */
function fixture(t: Cleanup, opts: FixtureOptions = {}): Fixture {
  const ctl = tmpDir(t, 'tegg-qa-ctl-');
  const log = path.join(ctl, 'args.log');
  fs.writeFileSync(path.join(ctl, 'log.mjs'), LOGGER);
  const step: Record<string, unknown> = {
    id: ID,
    dir: DIR,
    run: stepRun(ctl, log),
    level: 'push',
    testFiles: TEST_FILES,
    changedTests: true,
    ...(opts.step ?? {}),
  };
  const files: Files = {
    'qa.config.json': JSON.stringify({ steps: [step] }, null, 2) + '\n',
    [A]: 'test A: žluťoučký kůň\n',
    [B]: 'test B: úpěl ďábelské ódy\n',
    [C]: 'test C: příliš\n',
    [NOTES]: 'poznámky k testům\n',
    [LIB]: 'pomocný soubor\n',
  };
  const repo = makeRepo(t, { config: null, files });
  git(repo, ['config', 'core.quotePath', 'true']);
  return { repo, ctl, log };
}

function onFeature(f: Fixture): void {
  git(f.repo, ['checkout', '-q', '-b', 'feature']);
}

function change(f: Fixture, rels: string[], message: string): string {
  const files: Files = {};
  for (const rel of rels) files[rel] = `změněno: ${message} (${rel})\n`;
  writeFiles(f.repo, files);
  return commitAll(f.repo, message);
}

/** What `{files}` became in each run of the step so far: one array of arguments per run. */
function runs(f: Fixture): string[][] {
  if (!fs.existsSync(f.log)) return [];
  return fs.readFileSync(f.log, 'utf8').split('\n').filter((l) => l.length > 0).map((l) => JSON.parse(l) as string[]);
}

/** Paths relative to the step's dir `app`, as the shell gives them to the command (one argument each). */
function rel(...repoPaths: string[]): string[] {
  return repoPaths.map((p) => path.posix.relative(DIR, p));
}

function gate(f: Fixture, expected: number, args: string[] = ['push']): RunResult {
  const r = verify(f.repo, args);
  assertExit(r, expected, `verify ${args.join(' ')}`);
  return r;
}

function changedLine(n: number): string {
  return `- ${ID}: ${n} changed test file(s)`;
}

/** The step ran once more with exactly `files` (repository-relative, sorted) and the gate said so. */
function assertRanWith(f: Fixture, r: RunResult, files: string[], runCount: number, gateName = 'push'): any {
  const all = runs(f);
  assert.equal(all.length, runCount, `the step ran (run ${runCount})\n${describe(r)}`);
  assert.deepEqual(all[all.length - 1], rel(...files), `{files}: the changed test files relative to "${DIR}", each one argument\n${describe(r)}`);
  assert.ok(r.stdout.includes(changedLine(files.length)), `the gate prints "${changedLine(files.length)}"\n${describe(r)}`);
  const step = findStep(lastSummary(f.repo, gateName), ID);
  assert.deepEqual(step.changed, { files }, `summary entry: changed.files (repository-relative)\n${JSON.stringify(step)}`);
  return step;
}

/** The step didn't run and its result is `skipped` with the given reason line. */
function assertSkipped(f: Fixture, r: RunResult, reason: string, runCount: number, gateName = 'push'): void {
  assert.equal(runs(f).length, runCount, `the step must not run\n${describe(r)}`);
  const line = `- ${ID}: skipped (${reason})`;
  assert.ok(r.stdout.includes(line), `the gate prints "${line}"\n${describe(r)}`);
  const step = findStep(lastSummary(f.repo, gateName), ID);
  assert.equal(step.result, 'skipped', `summary: the step is skipped\n${JSON.stringify(step)}`);
  if (gateName === 'push') assert.equal(step.durationMs, 0, `summary: a skipped step has durationMs 0\n${JSON.stringify(step)}`);
}

// ---------------------------------------------------------------------------
// AC-1: the files a branch adds or modifies
// ---------------------------------------------------------------------------

test('ts_repeat_ac1_files_are_the_added_and_modified_test_files_relative_to_dir_and_single_quoted', (t) => {
  const f = fixture(t);
  onFeature(f);
  writeFiles(f.repo, { [A]: 'test A: změněno\n', [TRIP]: 'nový test: výlet do Brna\n', [NOTES]: 'změněné poznámky\n', [LIB]: 'změněno\n' });
  git(f.repo, ['rm', '-q', C]);
  commitAll(f.repo, 'Change A, add the trip test, delete C');
  const r = gate(f, 0);
  // A is modified and the trip test added; C is deleted, the notes file doesn't match testFiles, the library isn't a test.
  const step = assertRanWith(f, r, [A, TRIP], 1);
  assert.equal(step.result, 'pass', 'summary: the step passed');
  assert.equal(lastSummary(f.repo, 'push').result, 'pass', 'summary: the gate passed');
});

test('ts_repeat_ac1_changes_only_on_the_base_side_of_a_merge_are_not_given', (t) => {
  const f = fixture(t);
  onFeature(f);
  change(f, [A], 'Change A on the branch');
  git(f.repo, ['checkout', '-q', 'main']);
  change(f, [B], 'Change B on main');
  git(f.repo, ['checkout', '-q', 'feature']);
  git(f.repo, ['merge', '-q', '--no-ff', '--no-edit', 'main']);
  const parents = git(f.repo, ['rev-list', '--parents', '-n', '1', 'HEAD']).trim().split(' ');
  assert.equal(parents.length, 3, 'test setup: HEAD must be a merge commit');
  writeFiles(f.repo, { [TRIP]: 'nový test po sloučení\n' });
  commitAll(f.repo, 'Add the trip test after merging main');
  const r = gate(f, 0);
  // B came from main through the merge: it is not between the merge-base and HEAD.
  assertRanWith(f, r, [A, TRIP], 1);
});

test('ts_repeat_ac1_explicit_range_starts_at_the_merge_base_of_its_start_and_the_commit', (t) => {
  const f = fixture(t);
  onFeature(f);
  const first = change(f, [A], 'Change A');
  change(f, [B], 'Change B');
  writeFiles(f.repo, { [TRIP]: 'nový test\n' });
  commitAll(f.repo, 'Add the trip test');
  const r = gate(f, 0, ['push', '--range', `${first}..HEAD`]);
  assertRanWith(f, r, [B, TRIP], 1);
});

test('ts_repeat_ac1_main_merged_into_a_pushed_branch_does_not_count_as_changed', (t) => {
  const f = fixture(t);
  const remote = tmpDir(t, 'tegg-qa-remote-');
  git(remote, ['init', '-q', '--bare']);
  git(f.repo, ['remote', 'add', 'origin', remote]);
  git(f.repo, ['push', '-q', 'origin', 'main']);
  onFeature(f);
  const pushed = change(f, [A], 'Change A on the branch');
  // The branch is pushed: `@{upstream}` exists, so the default range starts at its last pushed commit (§3.2).
  git(f.repo, ['push', '-q', '-u', 'origin', 'feature']);
  git(f.repo, ['checkout', '-q', 'main']);
  change(f, [B], 'Change B on main');
  git(f.repo, ['push', '-q', 'origin', 'main']);
  git(f.repo, ['checkout', '-q', 'feature']);
  git(f.repo, ['merge', '-q', '--no-ff', '--no-edit', 'main']);
  change(f, [C], 'Change C on the branch');
  const sincePushed = git(f.repo, ['diff', '--name-only', pushed, 'HEAD']).split('\n').filter((l) => l.length > 0).sort();
  assert.deepEqual(sincePushed, [B, C], 'test setup: main\'s B lies between the last pushed commit and HEAD');
  // Only the branch's own change since the push; B came with main, A was in the pushed commit.
  const r = gate(f, 0);
  assertRanWith(f, r, [C], 1);
  // The pre-push hook's range `<remote sha>..<local sha>` gives the same.
  const r2 = gate(f, 0, ['push', '--range', `${pushed}..HEAD`]);
  assertRanWith(f, r2, [C], 2);
});

// ---------------------------------------------------------------------------
// AC-2: no changed test file; gates other than push
// ---------------------------------------------------------------------------

test('ts_repeat_ac2_empty_range_skips_the_step', (t) => {
  const f = fixture(t);
  // On main itself the merge-base equals HEAD: the range is empty.
  const r = gate(f, 0);
  assertSkipped(f, r, 'no changed test file', 0);
  assert.equal(r.stdout.includes(changedLine(0)), false, `no "0 changed test file(s)" line\n${describe(r)}`);
});

test('ts_repeat_ac2_range_that_changes_no_test_file_skips_the_step', (t) => {
  const f = fixture(t);
  onFeature(f);
  writeFiles(f.repo, { [NOTES]: 'změněné poznámky\n', [LIB]: 'změněno\n', 'README.md': '# změněno\n' });
  git(f.repo, ['rm', '-q', C]);
  commitAll(f.repo, 'Change no test file, delete C');
  const r = gate(f, 0);
  assertSkipped(f, r, 'no changed test file', 0);
  assert.equal(lastSummary(f.repo, 'push').result, 'pass', 'a skipped step does not fail the gate');
});

test('ts_repeat_ac2_nightly_never_runs_the_step', (t) => {
  const f = fixture(t);
  onFeature(f);
  change(f, [A], 'Change A');
  const r = gate(f, 0, ['nightly']);
  assertSkipped(f, r, 'push gate only', 0, 'nightly');
  // The same commit in the push gate runs it.
  const r2 = gate(f, 0);
  assertRanWith(f, r2, [A], 1);
});

// ---------------------------------------------------------------------------
// AC-3: failing runs, the step memo, partial runs
// ---------------------------------------------------------------------------

test('ts_repeat_ac3_failing_run_fails_the_push_gate', (t) => {
  const f = fixture(t);
  onFeature(f);
  change(f, [B], 'Change B');
  fs.writeFileSync(path.join(f.ctl, 'fail'), '');
  const r = gate(f, 1);
  const step = assertRanWith(f, r, [B], 1);
  assert.equal(step.result, 'fail', 'summary: the step failed');
  assert.equal(lastSummary(f.repo, 'push').result, 'fail', 'summary: the gate failed');
});

test('ts_repeat_ac3_step_memo_skips_it_when_inputs_are_unchanged', (t) => {
  const f = fixture(t, { step: { inputs: ['app'] } });
  onFeature(f);
  change(f, [A], 'Change A');
  const r1 = gate(f, 0);
  assertRanWith(f, r1, [A], 1);
  writeFiles(f.repo, { 'README.md': '# mimo vstupy\n' });
  commitAll(f.repo, 'Change a file outside the inputs');
  const r2 = gate(f, 0);
  assert.equal(runs(f).length, 1, `the step memo skips the second run\n${describe(r2)}`);
  assert.ok(r2.stdout.includes(`- ${ID}: skipped (inputs unchanged`), `the memo skip line\n${describe(r2)}`);
  assert.equal(findStep(lastSummary(f.repo, 'push'), ID).result, 'skipped', 'summary: skipped by the memo');
});

test('ts_repeat_ac3_partial_runs_do_not_apply_and_step_runs_gets_no_record', (t) => {
  const f = fixture(t, { step: { inputs: ['app'] } });
  onFeature(f);
  writeFiles(f.repo, { [A]: 'změněno\n', [TRIP]: 'nový test\n' });
  const first = commitAll(f.repo, 'Change A, add the trip test');
  const r1 = gate(f, 0);
  assertRanWith(f, r1, [A, TRIP], 1);
  const second = change(f, [B], 'Change B');
  const r2 = gate(f, 0);
  // Every test file the branch changed runs again, not only the one changed since the last pass.
  const step = assertRanWith(f, r2, [A, B, TRIP], 2);
  assert.equal(step.partial, undefined, `no partial run for a changedTests step\n${JSON.stringify(step)}`);
  assert.equal(r2.stdout.includes(`- ${ID}: partial run`), false, `no partial-run line\n${describe(r2)}`);
  const file = path.join(sharedDir(f.repo), 'step-runs.json');
  if (fs.existsSync(file)) {
    const text = fs.readFileSync(file, 'utf8');
    for (const sha of [first, second]) {
      assert.equal(text.includes(sha), false, `step-runs.json must hold no record of the changedTests step:\n${text}`);
    }
  }
});

// ---------------------------------------------------------------------------
// AC-4: configuration
// ---------------------------------------------------------------------------

function configRepo(t: Cleanup, step: Record<string, unknown>): string {
  return makeRepo(t, { config: null, files: { 'qa.config.json': JSON.stringify({ steps: [step] }, null, 2) + '\n' } });
}

test('ts_repeat_ac4_non_boolean_changed_tests_exits_2_naming_the_step', (t) => {
  for (const value of ['true', 1, null, 'ano']) {
    const repo = configRepo(t, { id: 'špatný-krok', run: 'true {files}', level: 'push', testFiles: TEST_FILES, changedTests: value });
    const r = verify(repo, ['push']);
    assertExit(r, 2, `verify push with changedTests ${JSON.stringify(value)}`);
    assert.ok(`${r.stdout}\n${r.stderr}`.includes('špatný-krok'), `the error names the step\n${describe(r)}`);
  }
});

test('ts_repeat_ac4_changed_tests_without_test_files_exits_2_naming_the_step', (t) => {
  const repo = configRepo(t, { id: 'bez-souborů', run: 'true', level: 'push', changedTests: true });
  const r = verify(repo, ['push']);
  assertExit(r, 2, 'verify push with changedTests true and no testFiles');
  assert.ok(`${r.stdout}\n${r.stderr}`.includes('bez-souborů'), `the error names the step\n${describe(r)}`);
  // false is valid without testFiles.
  const ok = configRepo(t, { id: 'bez-souborů', run: 'true', level: 'push', changedTests: false });
  assertExit(verify(ok, ['push']), 0, 'verify push with changedTests false and no testFiles');
});

test('ts_repeat_ac4_changed_tests_below_or_above_the_push_level_exits_2_naming_the_step', (t) => {
  for (const level of ['commit', 'nightly']) {
    const id = `krok-${level}`;
    const repo = configRepo(t, { id, run: 'true {files}', level, testFiles: TEST_FILES, changedTests: true });
    const r = verify(repo, ['push']);
    assertExit(r, 2, `verify push with changedTests true at level ${level}`);
    assert.ok(`${r.stdout}\n${r.stderr}`.includes(id), `the error names the step\n${describe(r)}`);
  }
});

test('ts_repeat_ac4_repository_config_repeats_changed_webkit_tests_three_times_without_retry', () => {
  const cfg = readJsonFile(path.join(REPO_ROOT, 'qa.config.json'), "the repository's qa.config.json");
  const steps = (cfg.steps as any[]).filter((s) => s?.changedTests === true);
  assert.equal(steps.length >= 1, true, `the repository's config has a step with changedTests: true: ${JSON.stringify(steps)}`);
  const step = steps.find((s) => s.level === 'push');
  assert.ok(step, `a changedTests step at level push: ${JSON.stringify(steps)}`);
  assert.equal(typeof step.testFiles, 'string', 'the step has testFiles');
  assert.ok(new RegExp(step.testFiles).test('app/webkit/x.test.ts'), `its testFiles select the WebKit test files: ${step.testFiles}`);
  assert.equal(new RegExp(step.testFiles).test('app/e2e/x.ac.test.ts'), false, `its testFiles select no real-app test: ${step.testFiles}`);
  assert.ok(String(step.run).includes('{files}'), `its run gets {files}: ${step.run}`);
  assert.ok(/--repeat-each[ =]3\b/.test(String(step.run)), `its run repeats each test three times: ${step.run}`);
  assert.ok(/--retries[ =]0\b/.test(String(step.run)), `its run has no retry: ${step.run}`);
});
