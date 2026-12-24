// TS-VERIFY AC-13 (D-3587): what small WebKit runs must not change (tools/qa/CONTRACT.md §3.5, §3.5.1). These passed
// before small runs existed: a full run waits for the gate lock and takes it, `globalSetup` returns at once inside a
// gate, and a run without a lock folder warns and goes on. The new behaviour is in small-run.ac.test.ts.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { makeRepo, REPO_ROOT, tmpDir } from './helpers.ts';
import { describeAsync, exitWithin, holdLock, lockEnv, startVerify, waitUntil } from './gate-lock-helpers.ts';
import { assertSetupWaits, assertStartsAtOnce, assertStartsNow, lifo, ownerOf, realTestFiles, smallArgs, startSetup } from './small-run-helpers.ts';

type Case = { name: string; args: () => string[]; workers?: number; env?: Record<string, string> };

const FULL: Case[] = [
  { name: 'without_arguments', args: () => [], workers: 6 },
  { name: 'with_three_workers', args: () => realTestFiles(1), workers: 3 },
  { name: 'with_four_files', args: () => [...realTestFiles(4), '--workers', '2'] },
  { name: 'with_a_short_filter', args: () => ['export', '--workers', '2'] },
  // The arguments start after the first word `test`, not after a value that is `test`.
  { name: 'with_headed_before_the_value_test', args: () => ['--headed', '--grep', 'test', ...realTestFiles(1)] },
  { name: 'on_the_dev_server', args: smallArgs, env: { TEGG_WEBKIT_DEV: '1' } },
  // The nightly dev-server step started by hand; found by the QA review, red before its fix (not a guard like the others).
  { name: 'on_the_nightly_dev_server', args: smallArgs, env: { VERIFY_WEBKIT_DEV: '1' } },
];

for (const c of FULL) {
  test(`ts_verify_ac13_full_run_${c.name}_waits_for_the_gate_lock_and_takes_it`, async (ctx) => {
    const t = lifo(ctx);
    const dir = tmpDir(t, 'tegg-qa-lock-');
    const gate = holdLock(t, dir);
    const run = startSetup(t, dir, c.args(), { workers: c.workers, env: c.env });
    const line = await assertSetupWaits(run, c.name);
    assert.match(line, /waiting for push in \/elsewhere/);
    gate.release();
    await assertStartsNow(run, `${c.name} once the lock is free`);
    const owner = ownerOf(dir, 'gate.lock');
    assert.deepEqual([owner.pid, owner.command], [run.pid, 'app webkit'], 'the full run holds gate.lock');
    assert.deepEqual(fs.readdirSync(dir), ['gate.lock'], 'and no other lock');
    await run.end();
    assert.deepEqual(fs.readdirSync(dir), [], 'the lock is gone after the run');
  });
}

test('ts_verify_ac13_verify_push_waits_for_a_full_run', async (ctx) => {
  const t = lifo(ctx);
  const dir = tmpDir(t, 'tegg-qa-lock-');
  const repo = makeRepo(t);
  const full = startSetup(t, dir, [], { workers: 6 });
  await assertStartsAtOnce(full, 'a full run with a free lock');
  const push = startVerify(t, repo, ['push'], lockEnv(dir));
  assert.ok(await waitUntil(() => /waiting for app webkit in /.test(push.stdout()), 20_000), `verify push waits\n${describeAsync(push)}`);
  await full.end();
  assert.deepEqual(await exitWithin(push, 30_000), { code: 0, signal: null }, `verify push runs after it\n${describeAsync(push)}`);
});

for (const command of ['push', 'nightly']) {
  test(`ts_verify_ac13_small_run_arguments_inside_a_${command}_gate_return_at_once_without_a_lock`, async (ctx) => {
    const t = lifo(ctx);
    const dir = tmpDir(t, 'tegg-qa-lock-');
    holdLock(t, dir, () => ({ command }));
    const run = startSetup(t, dir, smallArgs(), { env: { VERIFY_GATE_LOCK_HELD: '1' } });
    await assertStartsAtOnce(run, `small-run arguments inside ${command}`);
    assert.deepEqual(fs.readdirSync(dir), ['gate.lock'], 'no lock but the one of the gate');
  });
}

test('ts_verify_ac13_small_run_without_a_lock_folder_warns_and_starts', async (ctx) => {
  const t = lifo(ctx);
  const file = path.join(tmpDir(t, 'tegg-qa-out-'), 'soubor');
  fs.writeFileSync(file, 'není složka\n');
  const run = startSetup(t, path.join(file, 'locks'), smallArgs());
  await assertStartsAtOnce(run, 'a small run without a lock folder');
  assert.ok(run.stderr().includes('without the one-gate-at-a-time lock'), `it warns on stderr\n${describeAsync(run)}`);
  await run.end();
});

test('ts_verify_ac13_playwright_config_uses_the_tested_global_setup', () => {
  const config = fs.readFileSync(path.join(REPO_ROOT, 'app', 'playwright.config.ts'), 'utf8');
  assert.match(config, /^\s*globalSetup: '\.\/webkit\/gate-lock\.setup\.ts',$/m);
});
