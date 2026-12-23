// TS-I AC-4, AC-8, AC-9, AC-10: a faster check-red (D-3586). Black box against tools/qa/CONTRACT.md §1.2, §2, §3.2.1,
// §5.2 and §5.2.1. What already held before D-3586 is in red-check-guards.test.ts (red-first needs every testcase red).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { splitLibtestOutput } from '../src/cargo-junit.ts';
import { parseJunit } from '../src/junit.ts';
import {
  addWorktree, assertExit, commitAll, configJson, countLines, describe, k, readJsonFile, readText, sharedDir, sq,
  tmpDir, verify, writeFiles, type Config,
} from './helpers.ts';
import { RED_TEST, checkRed, counterFile, countingRunner, fakeRunner, nodeRunnerAfter, push, pushBlames, redRepo, stableBase } from './red-check-helpers.ts';

// Files of the fake runner (red-check-helpers.ts), relative to its folder `pkg`.
const RED_A = '// red fr_abc_01_AC1_název\n// red fr_abc_01_AC1_štítek\n';
const RED_B = '// red fr_abc_02_AC1_úkol\n';
const MIXED_B = '// red fr_abc_02_AC1_úkol\n// green fr_abc_02_AC2_hotovo\n';
const A = 'test/a.ac.test.ts';
const B = 'test/b.ac.test.ts';
const C = 'test/ž.ac.test.ts';
const inPkg = (files: Record<string, string>) =>
  Object.fromEntries(Object.entries(files).map(([rel, text]) => [`pkg/${rel}`, text]));

// ---------------------------------------------------------------------------
// AC-8: a passing check-red counts for the gate, in every checkout
// ---------------------------------------------------------------------------

const ONE_RED = { 't/new.ac.test.ts': RED_TEST };

test('ts_i_ac8_push_does_not_run_again_a_commit_check_red_passed', (t) => {
  const counter = counterFile(t);
  const { repo, sha } = redRepo(t, [countingRunner(counter)], ONE_RED);
  checkRed(repo, sha, 0, 'check-red for a red commit');
  assert.equal(countLines(counter), 1, 'check-red runs the runner once');
  const r = push(repo, 0, 'push after check-red', 'pass');
  assert.equal(countLines(counter), 1, `the push uses the record of check-red\n${describe(r)}`);
});

test('ts_i_ac8_check_red_in_main_checkout_counts_for_a_push_in_a_worktree', (t) => {
  const counter = counterFile(t);
  const { repo, sha } = redRepo(t, [countingRunner(counter)], ONE_RED);
  const wt = addWorktree(t, repo, 'druhá-větev');
  checkRed(repo, sha, 0, 'check-red in the main checkout');
  const r = push(wt, 0, 'push in the worktree', 'pass');
  assert.equal(countLines(counter), 1, `the worktree's push uses the main checkout's record\n${describe(r)}`);
});

test('ts_i_ac8_check_red_in_a_worktree_counts_for_a_push_in_the_main_checkout', (t) => {
  const counter = counterFile(t);
  const { repo, sha } = redRepo(t, [countingRunner(counter)], ONE_RED);
  const wt = addWorktree(t, repo, 'druhá-větev');
  checkRed(wt, sha, 0, 'check-red in the worktree');
  const r = push(repo, 0, 'push in the main checkout', 'pass');
  assert.equal(countLines(counter), 1, `the main checkout's push uses the worktree's record\n${describe(r)}`);
});

test('ts_i_ac8_commit_found_red_by_a_push_is_not_run_again_in_a_worktree', (t) => {
  const counter = counterFile(t);
  const { repo } = redRepo(t, [countingRunner(counter)], ONE_RED);
  const wt = addWorktree(t, repo, 'druhá-větev');
  push(repo, 0, 'push in the main checkout', 'pass');
  assert.equal(countLines(counter), 1, 'the first push runs the runner once');
  const r = push(wt, 0, 'push in the worktree', 'pass');
  assert.equal(countLines(counter), 1, `the worktree's push uses the first push's record\n${describe(r)}`);
});

test('ts_i_ac8_passing_check_red_is_recorded_in_the_shared_and_the_local_file', (t) => {
  const counter = counterFile(t);
  const { repo, sha } = redRepo(t, [countingRunner(counter)], ONE_RED);
  const wt = addWorktree(t, repo, 'druhá-větev');
  checkRed(wt, sha, 0, 'check-red in the worktree');
  for (const file of [path.join(sharedDir(repo), 'red-first.json'), path.join(wt, '.verify', 'red-first-cache.json')]) {
    const text = JSON.stringify(readJsonFile(file, 'the record of red commits'));
    assert.ok(text.includes(sha), `${file} holds the full sha ${sha}: ${text}`);
  }
});

test('ts_i_ac8_record_in_the_checkouts_own_file_alone_counts', (t) => {
  const counter = counterFile(t);
  const { repo, sha } = redRepo(t, [countingRunner(counter)], ONE_RED);
  checkRed(repo, sha, 0, 'check-red for a red commit');
  fs.rmSync(path.join(sharedDir(repo), 'red-first.json'), { force: true });
  const r = push(repo, 0, 'push without the shared record', 'pass');
  assert.equal(countLines(counter), 1, `the push uses the checkout's own record\n${describe(r)}`);
});

test('ts_i_ac8_only_batch_true_changes_the_fingerprint', (t) => {
  // The fake runner names the file in its report, so a batch of one file is one run too.
  const { runner, calls } = fakeRunner(t, 'plain', { dir: 'pkg' });
  const { repo, sha } = redRepo(t, [runner], inPkg({ [A]: RED_A }));
  checkRed(repo, sha, 0, 'check-red without batch');
  const setBatch = (batch: boolean) => {
    writeFiles(repo, { 'qa.config.json': configJson({ steps: [], acRunners: [{ ...runner, batch }] }) });
    commitAll(repo, `batch: ${batch}`);
  };
  setBatch(false);
  push(repo, 0, 'push with batch false', 'pass');
  assert.deepEqual(calls(), [[A]], '`batch: false` is the default: the record still counts');
  setBatch(true);
  push(repo, 0, 'push with batch true', 'pass');
  assert.deepEqual(calls(), [[A], [A]], '`batch: true` changes how the tests run: the commit runs again');
});

// ---------------------------------------------------------------------------
// AC-9: one run for all files of a batch runner, each file still judged
// ---------------------------------------------------------------------------

test('ts_i_ac9_batch_runner_runs_once_for_all_red_files_in_path_order', (t) => {
  const { runner, calls } = fakeRunner(t, 'plain', { dir: 'pkg', batch: true });
  const { repo, sha } = redRepo(t, [runner], inPkg({ [C]: RED_B, [B]: RED_B, [A]: RED_A }));
  checkRed(repo, sha, 0, 'check-red with three red files');
  assert.deepEqual(calls(), [[A, B, C]], 'one run, with every file in path order, relative to `dir`');
});

test('ts_i_ac9_batch_runner_runs_once_inside_the_push_gate', (t) => {
  const { runner, calls } = fakeRunner(t, 'plain', { dir: 'pkg', batch: true });
  const { repo } = redRepo(t, [runner], inPkg({ [A]: RED_A, [B]: RED_B }));
  push(repo, 0, 'push with two red files', 'pass');
  assert.deepEqual(calls(), [[A, B]], 'one run in the gate too');
});

test('ts_i_ac9_file_with_a_passing_testcase_fails_by_name_from_the_one_run', (t) => {
  const { runner, calls } = fakeRunner(t, 'plain', { dir: 'pkg', batch: true });
  const { repo } = redRepo(t, [runner], inPkg({ [A]: RED_A, [B]: MIXED_B }));
  pushBlames(repo, [`pkg/${B}`], [A], 'push with a passing testcase in one file');
  assert.deepEqual(calls(), [[A, B]], 'the one run is enough for the verdict');
});

test('ts_i_ac9_file_with_a_failure_that_is_no_assertion_fails_by_name_from_the_one_run', (t) => {
  const { runner, calls } = fakeRunner(t, 'plain', { dir: 'pkg', batch: true });
  const { repo } = redRepo(t, [runner], inPkg({ [A]: RED_A, [B]: `${RED_B}// error fr_abc_02_AC3_modul\n` }));
  pushBlames(repo, [`pkg/${B}`], [A], 'push with a TypeError in one file');
  assert.deepEqual(calls(), [[A, B]], 'the one run is enough for the verdict');
});

test('ts_i_ac9_classname_that_is_the_end_of_one_path_is_judged_from_the_one_run', (t) => {
  // Playwright's classnames are relative to its test folder. `x.ac.test.ts` also ends the name `ax.ac.test.ts`.
  const { runner, calls } = fakeRunner(t, 'short', { dir: 'pkg', batch: true });
  const [ax, x] = ['test/ax.ac.test.ts', 'test/x.ac.test.ts'];
  const { repo } = redRepo(t, [runner], inPkg({ [ax]: RED_A, [x]: MIXED_B }));
  pushBlames(repo, [`pkg/${x}`], [ax], 'push whose batch report names ax.ac.test.ts and x.ac.test.ts');
  assert.deepEqual(calls(), [[ax, x]], 'each testcase belongs to one file: the one run is enough');
});

test('ts_i_ac9_batch_applies_to_its_own_runner_only', (t) => {
  const batched = fakeRunner(t, 'plain', { dir: 'pkg', batch: true });
  const single = fakeRunner(t, 'plain', { dir: 'lib' });
  const { repo, sha } = redRepo(t, [batched.runner, single.runner], {
    ...inPkg({ [A]: RED_A, [B]: RED_B }), [`lib/${A}`]: RED_A, [`lib/${B}`]: RED_B,
  });
  checkRed(repo, sha, 0, 'check-red with files of two runners');
  assert.deepEqual(batched.calls(), [[A, B]], 'the batch runner runs once, with its own files');
  assert.deepEqual(single.calls(), [[A], [B]], 'the other runner runs once per file');
});

test('ts_i_ac9_testcase_of_an_unknown_file_makes_it_run_once_per_file', (t) => {
  const { runner, calls } = fakeRunner(t, 'stray', { dir: 'pkg', batch: true });
  const { repo, sha } = redRepo(t, [runner], inPkg({ [A]: RED_A, [B]: RED_B }));
  checkRed(repo, sha, 0, 'check-red whose batch report has a stray testcase');
  assert.deepEqual(calls(), [[A, B], [A], [B]], 'the batch, then one run per file');
});

test('ts_i_ac9_testcase_that_fits_two_files_makes_it_run_once_per_file', (t) => {
  const { runner, calls } = fakeRunner(t, 'short', { dir: 'pkg', batch: true });
  const [two, one] = ['test/dva/x.ac.test.ts', 'test/jedna/x.ac.test.ts'];
  const { repo } = redRepo(t, [runner], inPkg({ [one]: RED_A, [two]: MIXED_B }));
  pushBlames(repo, [`pkg/${two}`], [one], 'push whose batch report names only x.ac.test.ts');
  assert.deepEqual(calls(), [[two, one], [two], [one]], 'the batch, then one run per file');
});

test('ts_i_ac9_file_without_a_testcase_in_the_batch_is_judged_by_its_own_run', (t) => {
  const { runner, calls } = fakeRunner(t, 'drop', { dir: 'pkg', batch: true });
  const { repo, sha } = redRepo(t, [runner], inPkg({ [A]: RED_A, [B]: RED_B }));
  checkRed(repo, sha, 0, 'check-red whose batch report has nothing for b, which is red alone');
  assert.deepEqual(calls(), [[A, B], [A], [B]], 'the batch, then one run per file');
});

test('ts_i_ac9_file_that_never_has_a_testcase_fails_alone', (t) => {
  const { runner, calls } = fakeRunner(t, 'plain', { dir: 'pkg', batch: true });
  const { repo } = redRepo(t, [runner], inPkg({ [A]: RED_A, [B]: '// does not load\n' }));
  pushBlames(repo, [`pkg/${B}`], [A], 'push with a file that has no testcase');
  assert.deepEqual(calls(), [[A, B], [A], [B]], 'the batch, then one run per file');
});

test('ts_i_ac9_batch_that_is_not_a_boolean_exits_2', (t) => {
  const { runner, calls } = fakeRunner(t, 'plain', { dir: 'pkg' });
  const { repo, sha } = redRepo(t, [runner], inPkg({ [A]: RED_A }));
  for (const value of ['yes', 1, null]) {
    const config = { steps: [], acRunners: [{ ...runner, batch: value }] } as unknown as Config;
    writeFiles(repo, { 'qa.config.json': configJson(config) });
    checkRed(repo, sha, 2, `check-red with "batch": ${JSON.stringify(value)}`);
  }
  commitAll(repo, 'batch: null');
  assertExit(verify(repo, ['push']), 2, 'verify push with "batch": null');
  assert.deepEqual(calls(), [], 'a wrong configuration runs nothing');
});

// ---------------------------------------------------------------------------
// AC-10: the gates' worktree path and Cargo cache
// ---------------------------------------------------------------------------

const NO_INHERITED = { env: { CARGO_TARGET_DIR: undefined } };

/** A repo whose runner writes its CARGO_TARGET_DIR and its working directory; and what CONTRACT §3.2.1 says they are. */
function placeRepo(t: any) {
  const log = path.join(tmpDir(t, 'tegg-qa-out-'), 'place');
  const { repo, sha } = redRepo(t, [nodeRunnerAfter(`printf '%s\\n' "\${CARGO_TARGET_DIR-unset}" "$(pwd -P)" >> ${sq(log)}`)], ONE_RED);
  const wt = path.join(stableBase(repo), 'wt');
  const places = () => readText(log, 'what the runner saw').trim().split('\n');
  return { repo, sha, wt, places, expected: [path.join(repo, '.verify', 'cargo-target'), wt] };
}

test('ts_i_ac10_check_red_runs_in_the_stable_worktree_with_the_cargo_cache', (t) => {
  const { repo, sha, wt, places, expected } = placeRepo(t);
  assertExit(verify(repo, ['check-red', sha], NO_INHERITED), 0, 'check-red');
  assert.deepEqual(places(), expected, 'CARGO_TARGET_DIR and the working directory');
  assertExit(verify(repo, ['check-red', sha], NO_INHERITED), 0, 'second check-red');
  assert.deepEqual(places(), [...expected, ...expected], 'the same place every run');
  assert.equal(fs.existsSync(wt), false, 'the worktree is removed after the run');
});

test('ts_i_ac10_red_first_in_the_push_gate_runs_in_the_stable_worktree_with_the_cargo_cache', (t) => {
  const { repo, wt, places, expected } = placeRepo(t);
  assertExit(verify(repo, ['push'], NO_INHERITED), 0, 'verify push');
  assert.deepEqual(places(), expected, 'CARGO_TARGET_DIR and the working directory');
  assert.equal(fs.existsSync(wt), false, 'the worktree is removed after the run');
});

// ---------------------------------------------------------------------------
// AC-4: cargo's `Running` line after text a test printed without a line break
// ---------------------------------------------------------------------------

const RUNNING_A = '     Running tests/ac_a.rs (/t/deps/ac_a-1a2b3c)';
const RUNNING_B = '     Running tests/ac_b.rs (/t/deps/ac_b-4d5e6f)';
const UNBROKEN = 'čekám na úložiště…';
const OK_A = 'running 1 test\ntest fr_q_AC1_a ... ok\n\ntest result: ok. 1 passed; 0 failed; 0 ignored; 0 measured; 0 filtered out; finished in 0.00s\n';
const FAILED_B = `running 1 test
test fr_q_AC2_b ... FAILED

failures:

---- fr_q_AC2_b stdout ----

thread 'fr_q_AC2_b' (1) panicked at crates/p/tests/ac_b.rs:3:5:
assertion failed: false


failures:
    fr_q_AC2_b

test result: FAILED. 0 passed; 1 failed; 0 ignored; 0 measured; 0 filtered out; finished in 0.00s
`;

test('ts_i_ac4_running_line_after_unbroken_text_is_recognised', () => {
  const split = splitLibtestOutput(`\n${OK_A}\n\n${FAILED_B}`, `${RUNNING_A}\n${UNBROKEN}${RUNNING_B}\nerror: test failed\n`);
  assert.deepEqual(split.stems, ['ac_a', 'ac_b'], 'both `Running` lines count');
  assert.equal(split.blocks.length, 2, 'one block per binary');
});

const RUNNER = path.resolve(import.meta.dirname, '../src/cargo-junit.ts');

/** A `cargo` that logs its calls and answers with both binaries' output; the second `Running` line follows text. */
const FAKE_CARGO = `#!/bin/sh
echo "$@" >> "$FAKE_CARGO_DIR/calls.log"
cat "$FAKE_CARGO_DIR/stderr.txt" >&2
cat "$FAKE_CARGO_DIR/stdout.txt"
exit 101
`;

test('ts_i_ac4_batch_with_unbroken_text_needs_no_run_per_file', (t) => {
  const dir = tmpDir(t, 'tegg-qa-cargo-');
  writeFiles(dir, {
    'crates/p/Cargo.toml': '[package]\nname = "p"\nversion = "0.0.0"\n',
    'crates/p/tests/ac_a.rs': '#[test]\nfn fr_q_AC1_a() {}\n',
    'crates/p/tests/ac_b.rs': '#[test]\nfn fr_q_AC2_b() {\n    assert!(false);\n}\n',
    'bin/cargo': FAKE_CARGO,
    'stdout.txt': `\n${OK_A}\n\n${FAILED_B}\n`,
    'stderr.txt': `${RUNNING_A}\n${UNBROKEN}${RUNNING_B}\nerror: test failed, to rerun pass \`--test ac_b\`\n`,
  });
  fs.chmodSync(path.join(dir, 'bin/cargo'), 0o755);
  const report = path.join(dir, 'r.xml');
  const r = spawnSync(process.execPath, ['--no-warnings', RUNNER, '--junit', report, 'crates/p/tests/ac_a.rs', 'crates/p/tests/ac_b.rs'], {
    cwd: dir,
    encoding: 'utf8',
    env: { ...process.env, PATH: `${path.join(dir, 'bin')}:${process.env.PATH ?? ''}`, FAKE_CARGO_DIR: dir },
  });
  const calls = readText(path.join(dir, 'calls.log'), 'the calls of cargo').trim().split('\n');
  assert.equal(calls.length, 1, `one batched call and no call per file:\n${calls.join('\n')}\n${r.stderr}`);
  assert.match(calls[0]!, /--test ac_a --test ac_b/, 'the call batches both files');
  assert.equal(r.status, 1, `one binary failed, so the runner exits 1\n${r.stdout}\n${r.stderr}`);
  assert.doesNotMatch(r.stderr, /could not attribute/, 'no fallback is announced');
  assert.deepEqual(
    parseJunit(readText(report, 'the JUnit report')).map((c) => [c.classname, c.name, c.failure === undefined ? 'ok' : /AssertionError/.test(c.failure) ? 'assertion' : 'other']),
    [['p::ac_a', k('fr_q_AC1_a'), 'ok'], ['p::ac_b', k('fr_q_AC2_b'), 'assertion']],
    'each file has its own results',
  );
});
