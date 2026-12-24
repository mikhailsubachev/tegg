// TS-I AC-8, AC-9, AC-10 (D-3586): what must stay as it was when check-red got faster. These passed before the change,
// so they can't be in red-check-speed.ac.test.ts (red-first needs every testcase red). One exception, from the QA review:
// ts_i_ac8_changed_ac_test_patterns_after_check_red_run_again was red before its fix.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { commitAll, configJson, countLines, readText, sharedDir, sq, tmpDir, writeFiles } from './helpers.ts';
import {
  GREEN_TEST, RED_TEST, checkRed, counterFile, countingRunner, fakeRunner, nodeRunnerAfter, push, pushBlames, redRepo, stableBase,
} from './red-check-helpers.ts';

test('ts_i_ac8_failing_check_red_is_not_recorded', (t) => {
  const counter = counterFile(t);
  const { repo, sha } = redRepo(t, [countingRunner(counter)], { 't/new.ac.test.ts': GREEN_TEST });
  checkRed(repo, sha, 1, 'check-red for a passing test');
  assert.equal(countLines(counter), 1, 'check-red runs the runner');
  push(repo, 1, 'push after a failing check-red', 'fail');
  assert.equal(countLines(counter), 2, 'the push runs the commit again');
});

test('ts_i_ac8_changed_ac_runners_after_check_red_run_again', (t) => {
  const counter = counterFile(t);
  const runner = countingRunner(counter);
  const { repo, sha } = redRepo(t, [runner], { 't/new.ac.test.ts': RED_TEST });
  checkRed(repo, sha, 0, 'check-red for a red commit');
  writeFiles(repo, { 'qa.config.json': configJson({ steps: [], acRunners: [{ ...runner, run: `true; ${runner.run}` }] }) });
  commitAll(repo, 'Change AC runner command');
  push(repo, 0, 'push after changing acRunners', 'pass');
  assert.equal(countLines(counter), 2, 'a record made with another configuration does not count');
});

// Not a guard: red before its fix (QA review of D-3586), when the fingerprint covered only `acRunners`.
test('ts_i_ac8_changed_ac_test_patterns_after_check_red_run_again', (t) => {
  const { runner, calls } = fakeRunner(t, 'plain', { dir: 'pkg' });
  const { repo, sha } = redRepo(t, [runner], {
    'pkg/test/a.ac.test.ts': '// red fr_abc_01_AC1_název\n', 'pkg/test/b.ac.test.ts': '// red fr_abc_02_AC1_úkol\n',
  });
  const setPattern = (pattern: string) => {
    writeFiles(repo, { 'qa.config.json': configJson({ steps: [], acTestPatterns: [pattern], acRunners: [runner] }) });
    commitAll(repo, `acTestPatterns: ${pattern}`);
  };
  setPattern('^pkg/test/a\\.ac\\.test\\.ts$');
  checkRed(repo, sha, 0, 'check-red while only a is an AC test file');
  assert.deepEqual(calls(), [['test/a.ac.test.ts']], 'check-red runs a only');
  setPattern('^pkg/test/.*\\.ac\\.test\\.ts$');
  push(repo, 0, 'push after widening acTestPatterns', 'pass');
  assert.deepEqual(
    calls(), [['test/a.ac.test.ts'], ['test/a.ac.test.ts'], ['test/b.ac.test.ts']],
    'the record says nothing about b: the push runs the commit again, both files',
  );
});

test('ts_i_ac8_check_red_always_runs_the_tests', (t) => {
  const counter = counterFile(t);
  const { repo, sha } = redRepo(t, [countingRunner(counter)], { 't/new.ac.test.ts': RED_TEST });
  for (const n of [1, 2]) {
    checkRed(repo, sha, 0, `check-red run ${n}`);
    assert.equal(countLines(counter), n, `check-red run ${n} runs the runner`);
  }
});

test('ts_i_ac9_runner_without_batch_runs_once_per_file', (t) => {
  for (const batch of [undefined, false]) {
    const { runner, calls } = fakeRunner(t, 'plain', { dir: 'pkg', batch });
    const { repo, sha } = redRepo(t, [runner], {
      'pkg/test/a.ac.test.ts': '// red fr_abc_01_AC1_název\n', 'pkg/test/b.ac.test.ts': '// red fr_abc_02_AC1_úkol\n',
    });
    checkRed(repo, sha, 0, `check-red with batch ${batch}`);
    assert.deepEqual(calls(), [['test/a.ac.test.ts'], ['test/b.ac.test.ts']], `batch ${batch}: one run per file`);
  }
});

test('ts_i_ac9_skipped_testcase_in_a_batch_fails_by_name_unless_the_test_also_ran', (t) => {
  // CONTRACT §5.2 step 4 (D-2471): a skip counts as red only with a red twin of equal name and classname.
  const [a, b] = ['test/a.ac.test.ts', 'test/b.ac.test.ts'];
  const red = '// red fr_abc_01_AC1_název\n';
  const skipped = '// skipped fr_abc_01_AC1_název\n';
  const batchRepo = (textOfB: string) => {
    const { runner, calls } = fakeRunner(t, 'plain', { dir: 'pkg', batch: true });
    return { calls, ...redRepo(t, [runner], { [`pkg/${a}`]: red, [`pkg/${b}`]: textOfB }) };
  };

  // The red test of the same name in a is no twin: its classname is another file.
  const alone = batchRepo(`// red fr_abc_02_AC1_úkol\n${skipped}`);
  pushBlames(alone.repo, [`pkg/${b}`], [a], 'push with a skipped testcase in b');
  assert.deepEqual(alone.calls(), [[a, b]], 'a skip without a twin: one run');

  const twin = batchRepo(`${skipped}${red}`);
  push(twin.repo, 0, 'push with a skipped testcase that is red elsewhere in b', 'pass');
  assert.deepEqual(twin.calls(), [[a, b]], 'a skip with a red twin: one run');
});

test('ts_i_ac8_malformed_shared_record_does_not_fail_the_gate', (t) => {
  const counter = counterFile(t);
  const { repo } = redRepo(t, [countingRunner(counter)], { 't/new.ac.test.ts': RED_TEST });
  fs.mkdirSync(sharedDir(repo), { recursive: true });
  fs.writeFileSync(path.join(sharedDir(repo), 'red-first.json'), 'není JSON');
  push(repo, 0, 'push with a malformed shared red-first.json', 'pass');
  assert.equal(countLines(counter), 1, 'a malformed record is treated as empty: the tests run');
});

/** A repo with one red commit whose runner writes down the files of `src` and `t` and the text of `src/obsah.txt`. */
function listingRepo(t: any) {
  const log = path.join(tmpDir(t, 'tegg-qa-out-'), 'files');
  const { repo, sha } = redRepo(t, [nodeRunnerAfter(`{ ls src t; cat src/obsah.txt; } > ${sq(log)}`)], {
    't/new.ac.test.ts': RED_TEST, 'src/obsah.txt': 'zapsáno\n',
  });
  return { repo, sha, seen: () => readText(log, 'what the runner saw').split('\n') };
}
const COMMITTED = ['src:', 'obsah.txt', '', 't:', 'new.ac.test.ts', 'zapsáno', ''];

test('ts_i_ac10_check_red_sees_only_the_files_of_the_commit', (t) => {
  const { repo, sha, seen } = listingRepo(t);
  writeFiles(repo, { 'src/obsah.txt': 'nezapsaná změna\n', 'src/nezapsaný.txt': 'x\n', 't/later.ac.test.ts': GREEN_TEST });
  checkRed(repo, sha, 0, 'check-red with uncommitted files in the checkout');
  assert.deepEqual(seen(), COMMITTED, 'the committed files and text only');
});

test('ts_i_ac10_check_red_does_not_see_files_a_killed_run_left_in_the_stable_worktree', (t) => {
  const { repo, sha, seen } = listingRepo(t);
  writeFiles(path.join(stableBase(repo), 'wt'), { 'src/obsah.txt': 'zbytek\n', 'src/zbytek.txt': 'x\n', 't/zbytek.ac.test.ts': GREEN_TEST });
  checkRed(repo, sha, 0, 'check-red with files left in the stable worktree path');
  assert.deepEqual(seen(), COMMITTED, 'the committed files and text only');
});
