// Shared helpers for the small-run tests (D-3587, TS-VERIFY AC-13, tools/qa/CONTRACT.md §3.5.1). Black box: they call
// the app's Playwright `globalSetup` in a child process, as Playwright does, without Playwright or a browser.
// Not a test file itself. Nothing in this module may throw at load time.
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { cleanEnv, REPO_ROOT, tmpDir } from './helpers.ts';
import { describeAsync, killQuietly, lockEnv, sleepMs, waitUntil, type AsyncRun } from './gate-lock-helpers.ts';

type Cleanup = { after: (fn: () => void | Promise<void>) => void };

/**
 * Cleanup in reverse order. `node:test` runs `t.after` hooks in the order they were added and stops at the first that
 * throws, which would remove a lock folder while the processes that use it still run.
 */
export function lifo(t: { after: (fn: () => Promise<void>) => void }): Cleanup {
  const stack: Array<() => void | Promise<void>> = [];
  t.after(async () => {
    const errors: unknown[] = [];
    for (const fn of stack.reverse()) {
      try {
        await fn();
      } catch (e) {
        errors.push(e);
      }
    }
    if (errors.length > 0) throw new AggregateError(errors, 'test cleanup');
  });
  return { after: (fn) => void stack.push(fn) };
}

/** A process id that no process has (above the largest pid of macOS and Linux). */
export const DEAD_PID = 2 ** 22 + 1;

/** The app folder of this checkout, the one `globalSetup` knows. */
export const APP_DIR = path.join(REPO_ROOT, 'app');
const SETUP = path.join(APP_DIR, 'webkit', 'gate-lock.setup.ts');

/** The first `n` real test files of `app/webkit/`, as arguments relative to `app/`. */
export function realTestFiles(n: number): string[] {
  const files = fs.readdirSync(path.join(APP_DIR, 'webkit')).filter((f) => f.endsWith('.ac.test.ts')).sort().slice(0, n);
  assert.equal(files.length, n, `app/webkit/ has at least ${n} test files`);
  return files.map((f) => `webkit/${f}`);
}

/** The arguments of a small run of one real test file. */
export const smallArgs = () => [...realTestFiles(1), '--workers', '2'];

// Runs `globalSetup` with the command line of `playwright test <args>`, prints THROUGH and the nested-run variable once
// it returned, and exits when its stdin ends (the Playwright process ending normally).
const DRIVER = `
import { pathToFileURL } from 'node:url';
const [setup, workers, ...args] = process.argv.slice(2);
process.argv = [process.argv[0], '/usr/local/bin/playwright', 'test', ...args];
process.stdin.on('end', () => process.exit(0)).resume();
const mod = await import(pathToFileURL(setup).href);
await mod.default({ workers: Number(workers) });
console.log('THROUGH held=' + (process.env.VERIFY_GATE_LOCK_HELD ?? 'unset'));
`;

export type SetupRun = AsyncRun & {
  /** True once `globalSetup` returned. */
  through: () => boolean;
  /** The first printed line that contains `waiting for`, or ''. */
  waitingLine: () => string;
  /** Ends the run normally and waits for its exit. */
  end: () => Promise<void>;
};

/** Starts `globalSetup` as `playwright test <args>` with `workers` resolved workers would. SIGKILLed in `t.after`. */
export function startSetup(
  t: Cleanup,
  lockDir: string,
  args: string[],
  opts: { workers?: number; cwd?: string; env?: Record<string, string | undefined> } = {},
): SetupRun {
  const script = path.join(tmpDir(t, 'tegg-qa-driver-'), 'driver.mjs');
  fs.writeFileSync(script, DRIVER);
  const child = spawn(process.execPath, [script, SETUP, String(opts.workers ?? 2), ...args], {
    cwd: opts.cwd ?? APP_DIR,
    env: cleanEnv(lockEnv(lockDir, { TEGG_WEBKIT_DEV: undefined, ...opts.env })),
    stdio: ['pipe', 'pipe', 'pipe'],
  });
  let out = '';
  let err = '';
  child.stdout.setEncoding('utf8').on('data', (d: string) => (out += d));
  child.stderr.setEncoding('utf8').on('data', (d: string) => (err += d));
  child.stdin.on('error', () => {}); // the driver may be gone already
  let done = false;
  const exited = new Promise<{ code: number | null; signal: NodeJS.Signals | null }>((resolve) => {
    child.on('close', (code, signal) => {
      done = true;
      resolve({ code, signal });
    });
    child.on('error', () => {
      done = true;
      resolve({ code: null, signal: null });
    });
  });
  t.after(async () => {
    if (!done) killQuietly(child.pid);
    await exited;
  });
  const run: SetupRun = {
    child,
    pid: child.pid as number,
    exited,
    stdout: () => out,
    stderr: () => err,
    through: () => /^THROUGH /m.test(out),
    waitingLine: () => out.split('\n').slice(0, -1).find((l) => l.includes('waiting for')) ?? '',
    end: async () => {
      child.stdin.end();
      assert.ok(await waitUntil(() => done, 10_000), `the run exits\n${describeAsync(run)}`);
      assert.deepEqual(await exited, { code: 0, signal: null }, `the run exits normally\n${describeAsync(run)}`);
    },
  };
  return run;
}

/** Waits until the run is through, waits for a lock or has exited, whichever comes first. */
async function settled(run: SetupRun): Promise<void> {
  await waitUntil(() => run.through() || run.waitingLine() !== '' || run.child.exitCode !== null, 20_000);
}

/** Asserts that `globalSetup` returned without waiting for any lock. */
export async function assertStartsAtOnce(run: SetupRun, what: string): Promise<void> {
  await settled(run);
  assert.equal(run.waitingLine(), '', `${what}: doesn't wait\n${describeAsync(run)}`);
  assert.equal(run.through(), true, `${what}: starts\n${describeAsync(run)}`);
}

/** Asserts that `globalSetup` waits, also some polls after it said so, and returns the line it printed. */
export async function assertSetupWaits(run: SetupRun, what: string): Promise<string> {
  await settled(run);
  assert.notEqual(run.waitingLine(), '', `${what}: prints a waiting line\n${describeAsync(run)}`);
  await sleepMs(500); // fixed-wait: asserting that the run doesn't start
  assert.equal(run.through(), false, `${what}: hasn't started\n${describeAsync(run)}`);
  assert.equal(run.child.exitCode, null, `${what}: still waits\n${describeAsync(run)}`);
  return run.waitingLine();
}

/** Asserts that a run that waited starts now. */
export async function assertStartsNow(run: SetupRun, what: string): Promise<void> {
  assert.ok(await waitUntil(() => run.through(), 20_000), `${what}: starts\n${describeAsync(run)}`);
}

/** The owner record of `<dir>/<lock>`; fails by assertion if there is none. */
export function ownerOf(dir: string, lock: 'gate.lock' | 'small.lock'): any {
  const file = path.join(dir, lock, 'owner.json');
  assert.ok(fs.existsSync(file), `expected ${file} to exist; the lock folder holds: ${fs.readdirSync(dir).join(', ') || 'nothing'}`);
  return JSON.parse(fs.readFileSync(file, 'utf8'));
}

/** Writes a lock whose owner is gone (or the given record; `null` for a lock without an owner record). */
export function writeLock(dir: string, name: string, record: Record<string, unknown> | null = {}): void {
  fs.mkdirSync(path.join(dir, name), { recursive: true });
  if (record === null) return;
  const owner = { pid: DEAD_PID, command: 'app webkit small', checkout: '/gone', started: '2026-10-31T09:00:00+01:00', id: 'gone', ...record };
  fs.writeFileSync(path.join(dir, name, 'owner.json'), JSON.stringify(owner));
}
