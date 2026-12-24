// TS-VERIFY AC-13 (D-3587): one small WebKit run may go beside a gate. Black box against tools/qa/CONTRACT.md §3.5.1:
// `smallRun(args, workers, appDir)` as tables over a temporary app folder, and the locks through the app's Playwright
// `globalSetup` in child processes. "Waits" is proven by the printed line. Behaviour that holds without small runs too
// is in small-run-guards.test.ts. Every test uses its own lock folder (tests run with --test-concurrency=2).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { assertExit, makeRepo, output, REPO_ROOT, sq, tmpDir, verify, writeFiles } from './helpers.ts';
import {
  bootTime, describeAsync, exitWithin, holdLock, lockEnv, procStartOf, startVerify, waitUntil,
} from './gate-lock-helpers.ts';
import {
  assertSetupWaits, assertStartsAtOnce, assertStartsNow, lifo, ownerOf, realTestFiles, smallArgs, startSetup, writeLock,
} from './small-run-helpers.ts';

// ---------------------------------------------------------------------------
// Which runs are small: smallRun(args, workers, appDir)
// ---------------------------------------------------------------------------

type SmallRun = (args: string[], workers: number, appDir: string) => boolean;

async function loadSmallRun(): Promise<SmallRun> {
  const file = path.join(REPO_ROOT, 'tools', 'qa', 'src', 'small-run.ts');
  let mod: any;
  try {
    mod = await import(pathToFileURL(file).href);
  } catch (e) {
    assert.fail(`tools/qa/src/small-run.ts must load: ${e}`);
  }
  assert.equal(typeof mod.smallRun, 'function', 'small-run.ts exports smallRun');
  return mod.smallRun;
}

const A = 'webkit/a.ac.test.ts';
const B = 'webkit/bug_1_přílohy.test.ts';
const C = 'webkit/štítky.ac.test.ts';
const D = 'webkit/d.ac.test.ts';

function makeApp(t: any): string {
  const app = path.join(tmpDir(t, 'tegg-qa-app-'), 'Žluťoučký kůň', 'app');
  writeFiles(app, {
    [A]: '', [B]: '', [C]: '', [D]: '',
    'webkit/graph-helpers.ts': '',
    'webkit/složka.ac.test.ts/uvnitř.txt': '',
    'e2e/e.ac.test.ts': '',
    'kořen.ac.test.ts': '',
  });
  return app;
}

type Row = [args: string[], workers?: number];

/** Checks `smallRun` for every row (2 workers unless given) and lists the rows with another answer. */
async function assertRows(t: any, expected: boolean, rows: Row[]) {
  const smallRun = await loadSmallRun();
  const saved = process.env.TEGG_WEBKIT_DEV;
  delete process.env.TEGG_WEBKIT_DEV;
  t.after(() => {
    if (saved !== undefined) process.env.TEGG_WEBKIT_DEV = saved;
  });
  const app = makeApp(t);
  const wrong = rows
    .map(([args, workers = 2]) => ({ args: args.join(' '), workers, got: smallRun(args, workers, app) }))
    .filter((r) => r.got !== expected);
  assert.deepEqual(wrong, [], `smallRun returns ${expected} for every row`);
}

test('ts_verify_ac13_one_to_three_existing_test_files_are_small', async (ctx) => {
  const t = lifo(ctx);
  await assertRows(t, true, [[[A]], [[A, B]], [[A, B, C]], [[C, A], 1]]);
});

test('ts_verify_ac13_the_same_file_twice_counts_once', async (ctx) => {
  const t = lifo(ctx);
  await assertRows(t, true, [[[A, A]], [[A, B, C, A]], [[`${A}:3`, `${A}:9`, B, C]], [[A, `${A}:3:5`, B, C]]]);
});

test('ts_verify_ac13_a_file_may_have_a_line_and_a_column', async (ctx) => {
  const t = lifo(ctx);
  await assertRows(t, true, [[[`${A}:12`]], [[`${B}:12:7`]], [[`${A}:1`, `${B}:2:3`, C]]]);
});

test('ts_verify_ac13_no_file_or_four_files_make_a_full_run', async (ctx) => {
  const t = lifo(ctx);
  await assertRows(t, false, [[[]], [['--workers', '2']], [[A, B, C, D]], [[`${A}:1`, B, `${C}:2:3`, D]]]);
});

test('ts_verify_ac13_more_than_two_workers_make_a_full_run', async (ctx) => {
  const t = lifo(ctx);
  // The resolved number counts, not the argument.
  await assertRows(t, false, [[[A], 3], [[A, '--workers', '3'], 3], [[A, '--workers', '1'], 5]]);
});

test('ts_verify_ac13_a_filter_that_is_no_existing_test_file_of_webkit_makes_a_full_run', async (ctx) => {
  const t = lifo(ctx);
  await assertRows(t, false, [
    [['export']],
    [['a.ac.test.ts']],
    [['webkit/']],
    [['webkit/a']],
    [['webkit/.*']],
    [['webkit/chybí.ac.test.ts']],
    [['webkit/chybí.ac.test.ts:3']],
    [[`${A}:tři`]],
    [['e2e/e.ac.test.ts']],
    [['webkit/../e2e/e.ac.test.ts']],
    [['kořen.ac.test.ts']],
    [['webkit/graph-helpers.ts']],
    [['webkit/složka.ac.test.ts']], // a folder
    [[A, 'export']], // one bad filter is enough
    [['webkit/chybí.ac.test.ts', A]],
  ]);
});

test('ts_verify_ac13_listed_options_with_a_value_keep_a_run_small', async (ctx) => {
  const t = lifo(ctx);
  const long: Array<[string, string]> = [
    ['--workers', '2'], ['--grep', 'přílohy a štítky'], ['--grep-invert', 'export'], ['--project', 'webkit'],
    ['--reporter', 'line'], ['--retries', '0'], ['--timeout', '30000'], ['--repeat-each', '3'], ['--max-failures', '1'],
    ['--output', '/tmp/výsledky'], ['--trace', 'on'],
  ];
  const short: Array<[string, string]> = [['-j', '2'], ['-g', 'přílohy'], ['-G', 'export']];
  await assertRows(t, true, [
    ...[...long, ...short].flatMap(([o, v]): Row[] => [[[A, o, v]], [[A, `${o}=${v}`]]]),
    ...[...long, ...short].filter(([o]) => o !== '--project').map(([o, v]): Row => [[o, v, A]]),
    [[A, '-j2']],
    [['-j1', A], 1],
    [['--project=webkit', A]],
    [long.flat().concat(A, B, C)],
  ]);
});

test('ts_verify_ac13_listed_options_without_a_value_keep_a_run_small', async (ctx) => {
  const t = lifo(ctx);
  const flags = ['-x', '--quiet', '--forbid-only', '--fully-parallel', '--pass-with-no-tests'];
  await assertRows(t, true, [
    ...flags.flatMap((f): Row[] => [[[A, f]], [[f, A]]]),
    [[...flags, A, B, C]],
  ]);
});

test('ts_verify_ac13_the_value_of_an_option_is_not_a_file', async (ctx) => {
  const t = lifo(ctx);
  await assertRows(t, true, [[[A, B, C, '--grep', D]], [['--grep', 'export', A]]]);
  await assertRows(t, false, [[['--grep', A]], [['-g', A]], [[`--grep=${A}`]]]);
});

test('ts_verify_ac13_any_other_option_makes_a_full_run', async (ctx) => {
  const t = lifo(ctx);
  await assertRows(t, false, [
    [[A, '--ui']],
    [['--ui', A]],
    [[A, '--ui-port=9000']],
    [[A, '--debug']],
    [[A, '--headed']],
    [[A, '-c', 'jiný.config.ts']],
    [[A, '-c=jiný.config.ts']],
    [[A, '--config', 'jiný.config.ts']],
    [[A, '--config=jiný.config.ts']],
    [[A, '--only-changed']],
    [[A, '--only-changed=main']],
    [[A, '--last-failed']],
    [[A, '--update-snapshots']],
    [[A, '-u']],
    [[A, '--neznámá']],
    [[A, '--workersx=2']],
    [[A, '--quiet', '--headed']],
    [[A, '--grep']], // the value is missing
  ]);
});

test('ts_verify_ac13_two_project_names_make_a_full_run', async (ctx) => {
  const t = lifo(ctx);
  await assertRows(t, false, [
    [[A, '--project', 'webkit', '--project', 'phone']],
    [[A, '--project=webkit', '--project=phone']],
    [[A, '--project=webkit', '--project', 'phone']],
    [[A, '--project', 'webkit', 'phone']],
    [['--project', 'webkit', A]], // Playwright reads the file as a second project name
  ]);
});

test('ts_verify_ac13_the_dev_server_makes_a_full_run', async (ctx) => {
  const t = lifo(ctx);
  const smallRun = await loadSmallRun();
  const app = makeApp(t);
  const saved = process.env.TEGG_WEBKIT_DEV;
  t.after(() => {
    if (saved === undefined) delete process.env.TEGG_WEBKIT_DEV;
    else process.env.TEGG_WEBKIT_DEV = saved;
  });
  process.env.TEGG_WEBKIT_DEV = '1';
  assert.equal(smallRun([A], 1, app), false, 'with TEGG_WEBKIT_DEV=1');
  delete process.env.TEGG_WEBKIT_DEV;
  assert.equal(smallRun([A], 1, app), true, 'the same run without it');
});

// ---------------------------------------------------------------------------
// Beside a gate
// ---------------------------------------------------------------------------

for (const command of ['push', 'merge', 'check-red', 'hook pre-push', 'app webkit']) {
  test(`ts_verify_ac13_small_run_starts_while_${command.replace(/\W+/g, '_')}_holds_the_gate_lock`, async (ctx) => {
    const t = lifo(ctx);
    const dir = tmpDir(t, 'tegg-qa-lock-');
    const gate = holdLock(t, dir, () => ({ command }));
    const run = startSetup(t, dir, smallArgs());
    await assertStartsAtOnce(run, `a small run beside ${command}`);
    assert.equal(ownerOf(dir, 'small.lock').pid, run.pid, 'the small run holds small.lock');
    assert.equal(ownerOf(dir, 'gate.lock').pid, gate.pid, `${command} still holds gate.lock`);
    await run.end();
    assert.deepEqual(fs.readdirSync(dir), ['gate.lock'], 'the run leaves only the lock of the gate');
  });
}

test('ts_verify_ac13_small_run_holds_small_lock_with_the_owner_record_and_never_gate_lock', async (ctx) => {
  const t = lifo(ctx);
  const dir = tmpDir(t, 'tegg-qa-lock-');
  const seen = new Set<string>();
  const watcher = fs.watch(dir, (_event, name) => seen.add(String(name)));
  t.after(() => watcher.close());
  const run = startSetup(t, dir, [...realTestFiles(3), '--workers=2', '--reporter', 'line']);
  await assertStartsAtOnce(run, 'a small run');
  const owner = ownerOf(dir, 'small.lock');
  assert.equal(owner.pid, run.pid, `owner.pid: ${JSON.stringify(owner)}`);
  assert.equal(owner.command, 'app webkit small', `owner.command: ${JSON.stringify(owner)}`);
  assert.equal(owner.checkout, REPO_ROOT, `owner.checkout is the repository root: ${JSON.stringify(owner)}`);
  assert.ok(!Number.isNaN(Date.parse(owner.started)), `owner.started is ISO 8601: ${JSON.stringify(owner)}`);
  assert.match(owner.id, /./, `owner.id is a non-empty string: ${JSON.stringify(owner)}`);
  if (process.platform === 'darwin') {
    assert.equal(owner.procStart, procStartOf(run.pid), `owner.procStart: ${JSON.stringify(owner)}`);
    assert.equal(owner.boot, bootTime(), `owner.boot: ${JSON.stringify(owner)}`);
  }
  assert.match(run.stdout(), /^THROUGH held=unset$/m, 'VERIFY_GATE_LOCK_HELD is not set');
  assert.deepEqual(fs.readdirSync(dir), ['small.lock'], 'the lock folder while the run goes on');
  await run.end();
  assert.deepEqual(fs.readdirSync(dir), [], 'the lock is gone after the run');
  fs.writeFileSync(path.join(dir, 'konec'), ''); // once the watcher reports it, it has reported everything before it
  assert.ok(await waitUntil(() => seen.has('konec'), 10_000), `the watcher reports the last file: ${[...seen].join(', ')}`);
  assert.ok(seen.has('small.lock'), `the watcher saw small.lock: ${[...seen].join(', ')}`);
  assert.deepEqual([...seen].filter((n) => n.startsWith('gate.lock')), [], 'gate.lock was never touched');
});

test('ts_verify_ac13_small_run_finds_its_files_from_its_own_checkout_not_the_current_folder', async (ctx) => {
  const t = lifo(ctx);
  const dir = tmpDir(t, 'tegg-qa-lock-');
  holdLock(t, dir);
  const run = startSetup(t, dir, smallArgs(), { cwd: REPO_ROOT });
  await assertStartsAtOnce(run, 'a small run started in the repository root');
  assert.equal(ownerOf(dir, 'small.lock').pid, run.pid);
});

/** A small run that holds its lock. */
async function runningSmall(t: any, dir: string) {
  const small = startSetup(t, dir, smallArgs());
  await assertStartsAtOnce(small, 'the small run');
  assert.equal(ownerOf(dir, 'small.lock').pid, small.pid, 'the small run holds small.lock');
  return small;
}

for (const [name, args] of [['push', ['push']], ['check_red', ['check-red', 'HEAD']], ['nightly', ['nightly']]] as const) {
  test(`ts_verify_ac13_verify_${name}_starts_while_a_small_run_goes_on`, async (ctx) => {
    const t = lifo(ctx);
    const dir = tmpDir(t, 'tegg-qa-lock-');
    const repo = makeRepo(t);
    const small = await runningSmall(t, dir);
    const r = verify(repo, [...args], { env: lockEnv(dir), timeout: 30_000 });
    assert.notEqual(r.status, null, `verify ${args.join(' ')} ends while the small run goes on\n${r.stdout}\n${r.stderr}`);
    assert.doesNotMatch(r.stdout, /waiting for/, `verify ${args.join(' ')} doesn't wait`);
    assertExit(r, name === 'check_red' ? 1 : 0, `verify ${args.join(' ')}`);
    if (name === 'check_red') assert.match(output(r), /no AC tests added/, 'check-red got as far as looking at HEAD');
    assert.equal(ownerOf(dir, 'small.lock').pid, small.pid, 'the small run still holds its lock');
  });
}

test('ts_verify_ac13_full_webkit_run_starts_while_a_small_run_goes_on', async (ctx) => {
  const t = lifo(ctx);
  const dir = tmpDir(t, 'tegg-qa-lock-');
  const small = await runningSmall(t, dir);
  const full = startSetup(t, dir, [], { workers: 6 });
  await assertStartsAtOnce(full, 'a full run beside a small one');
  assert.equal(ownerOf(dir, 'gate.lock').pid, full.pid, 'the full run holds gate.lock');
  assert.equal(ownerOf(dir, 'small.lock').pid, small.pid, 'the small run still holds small.lock');
});

// ---------------------------------------------------------------------------
// One small run at a time
// ---------------------------------------------------------------------------

test('ts_verify_ac13_second_small_run_waits_for_the_first_and_starts_after_it', async (ctx) => {
  const t = lifo(ctx);
  const dir = tmpDir(t, 'tegg-qa-lock-');
  const first = await runningSmall(t, dir);
  const second = startSetup(t, dir, smallArgs());
  const line = await assertSetupWaits(second, 'the second small run');
  assert.ok(line.includes('app webkit small'), `the line names the owner's command: ${line}`);
  assert.ok(line.includes(REPO_ROOT), `the line names the owner's checkout: ${line}`);
  assert.equal(ownerOf(dir, 'small.lock').pid, first.pid, 'the first run still holds small.lock');
  await first.end();
  await assertStartsNow(second, 'the second small run once the first ended');
  assert.equal(ownerOf(dir, 'small.lock').pid, second.pid, 'the second run holds small.lock now');
  await second.end();
  assert.deepEqual(fs.readdirSync(dir), [], 'nothing is left in the lock folder');
});

test('ts_verify_ac13_second_small_run_starts_when_the_first_is_killed', async (ctx) => {
  const t = lifo(ctx);
  const dir = tmpDir(t, 'tegg-qa-lock-');
  const first = await runningSmall(t, dir);
  const second = startSetup(t, dir, smallArgs());
  await assertSetupWaits(second, 'the second small run');
  process.kill(first.pid, 'SIGKILL');
  assert.deepEqual(await exitWithin(first, 10_000), { code: null, signal: 'SIGKILL' }, 'the first run is killed');
  await assertStartsNow(second, 'the second small run once the first was killed');
  assert.equal(ownerOf(dir, 'small.lock').pid, second.pid, 'the second run holds small.lock now');
  await second.end();
  assert.deepEqual(fs.readdirSync(dir), [], 'nothing is left in the lock folder');
});

async function assertTakenOver(t: any, dir: string, what: string) {
  const run = startSetup(t, dir, smallArgs());
  await assertStartsAtOnce(run, what);
  assert.equal(ownerOf(dir, 'small.lock').pid, run.pid, `${what}: the new run holds small.lock`);
  await run.end();
  assert.deepEqual(fs.readdirSync(dir), [], `${what}: nothing is left in the lock folder`);
}

test('ts_verify_ac13_small_lock_of_an_exited_process_is_taken_over', async (ctx) => {
  const t = lifo(ctx);
  const dir = tmpDir(t, 'tegg-qa-lock-');
  writeLock(dir, 'small.lock');
  await assertTakenOver(t, dir, 'a small.lock whose owner is gone');
});

test('ts_verify_ac13_small_lock_without_owner_record_is_taken_over', async (ctx) => {
  const t = lifo(ctx);
  const dir = tmpDir(t, 'tegg-qa-lock-');
  writeLock(dir, 'small.lock', null);
  await assertTakenOver(t, dir, 'a small.lock without owner.json');
});

test('ts_verify_ac13_small_lock_with_a_reused_pid_is_taken_over', async (ctx) => {
  const t = lifo(ctx);
  const dir = tmpDir(t, 'tegg-qa-lock-');
  writeLock(dir, 'small.lock', { pid: process.pid, procStart: 'Thu Jan  1 00:00:00 1970' });
  await assertTakenOver(t, dir, 'a small.lock whose pid belongs to another process now');
});

test('ts_verify_ac13_leftovers_of_stale_small_runs_are_removed', async (ctx) => {
  const t = lifo(ctx);
  const dir = tmpDir(t, 'tegg-qa-lock-');
  writeLock(dir, 'small.lock.0f0f-draft');
  await assertTakenOver(t, dir, 'a leftover next to small.lock');
});

// ---------------------------------------------------------------------------
// Long gates
// ---------------------------------------------------------------------------

for (const [command, args] of [
  ['nightly', ['nightly']],
  ['milestone', ['milestone', '--milestone', 'MS1']],
  ['release', ['release']],
] as const) {
  test(`ts_verify_ac13_small_run_waits_for_a_running_${command}_gate`, async (ctx) => {
    const t = lifo(ctx);
    // The real gate, so its owner record is the one the small run has to recognize.
    const dir = tmpDir(t, 'tegg-qa-lock-');
    const out = tmpDir(t, 'tegg-qa-out-');
    const [started, stop] = [path.join(out, 'started'), path.join(out, 'stop')];
    // The step ends when the test says so, and after two minutes at the latest if the test process was killed.
    const run = `touch ${sq(started)}; i=0; while [ ! -e ${sq(stop)} ] && [ $i -lt 1200 ]; do sleep 0.1; i=$((i+1)); done`;
    const repo = makeRepo(t, { config: { steps: [{ id: 'long', run, level: 'nightly' }] } });
    const gate = startVerify(t, repo, [...args], lockEnv(dir));
    try {
      assert.ok(await waitUntil(() => fs.existsSync(started), 30_000), `the ${command} gate runs its step\n${describeAsync(gate)}`);
      const small = startSetup(t, dir, smallArgs());
      const line = await assertSetupWaits(small, `a small run beside ${command}`);
      assert.ok(line.includes(command) && line.includes(repo), `the line names the gate and its checkout: ${line}`);
      assert.equal(ownerOf(dir, 'small.lock').pid, small.pid, 'it holds small.lock while it waits');
      assert.equal(ownerOf(dir, 'gate.lock').pid, gate.pid, `${command} holds gate.lock`);
      fs.writeFileSync(stop, '');
      assert.notEqual(await exitWithin(gate, 30_000), 'timeout', `the ${command} gate ends\n${describeAsync(gate)}`);
      await assertStartsNow(small, `the small run once ${command} ended`);
      assert.deepEqual(fs.readdirSync(dir), ['small.lock'], 'the small run never takes gate.lock');
    } finally {
      // Let the gate end by itself, so it removes its worktree in the temporary folder.
      fs.writeFileSync(stop, '');
      await exitWithin(gate, 30_000);
    }
  });

  test(`ts_verify_ac13_small_run_does_not_wait_for_a_stale_${command}_lock`, async (ctx) => {
    const t = lifo(ctx);
    const dir = tmpDir(t, 'tegg-qa-lock-');
    writeLock(dir, 'gate.lock', { command });
    const run = startSetup(t, dir, smallArgs());
    await assertStartsAtOnce(run, `a small run beside a stale ${command} lock`);
    assert.equal(ownerOf(dir, 'small.lock').pid, run.pid, 'the small run holds small.lock');
  });
}

test('ts_verify_ac13_small_run_that_ends_while_it_waits_for_a_long_gate_releases_small_lock', async (ctx) => {
  const t = lifo(ctx);
  const dir = tmpDir(t, 'tegg-qa-lock-');
  holdLock(t, dir, () => ({ command: 'nightly' }));
  const run = startSetup(t, dir, smallArgs());
  await assertSetupWaits(run, 'a small run beside nightly');
  assert.equal(ownerOf(dir, 'small.lock').pid, run.pid, 'it holds small.lock while it waits');
  await run.end();
  assert.deepEqual(fs.readdirSync(dir), ['gate.lock'], 'only the lock of the gate is left');
});

// ---------------------------------------------------------------------------
// Full runs
// ---------------------------------------------------------------------------

test('ts_verify_ac13_waiting_line_of_a_full_run_says_how_to_start_a_small_one', async (ctx) => {
  const t = lifo(ctx);
  const dir = tmpDir(t, 'tegg-qa-lock-');
  holdLock(t, dir);
  const run = startSetup(t, dir, ['export'], { workers: 6 });
  const line = await assertSetupWaits(run, 'a full run');
  assert.match(line, /waiting for push in \/elsewhere/);
  assert.ok(line.includes('--workers 2'), `the line names --workers 2: ${line}`);
  await run.end();
});
