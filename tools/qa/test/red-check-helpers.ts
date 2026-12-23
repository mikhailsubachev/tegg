// Shared set-ups of red-check-speed.ac.test.ts and red-check-guards.test.ts (D-3586). Not a test file itself.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {
  NODE_AC_RUNNER, assertExit, checkMessages, commitAll, describe, findCheck, git, lastSummary, makeRepo, sq, tmpDir, verify,
  writeFiles, type Config, type Files, type RunResult,
} from './helpers.ts';

export type Runner = NonNullable<Config['acRunners']>[number];

export const RED_TEST = `import { test } from 'node:test';
import assert from 'node:assert/strict';
test('fr_abc_01_AC1_title_keeps_diacritics', () => {
  assert.equal('Prilis zlutoucky kun', 'Příliš žluťoučký kůň');
});
`;
export const GREEN_TEST = `import { test } from 'node:test';
import assert from 'node:assert/strict';
test('fr_abc_01_AC2_already_passes', () => {
  assert.equal('Úterý'.normalize('NFC'), 'Úterý');
});
`;

/** The node runner, with `before` (a shell command) run first. */
export function nodeRunnerAfter(before: string): Runner {
  return { ...NODE_AC_RUNNER, run: `${before}; ${NODE_AC_RUNNER.run}` };
}

/** A runner that appends a line to `counter` (outside the repo) and then runs the normal node runner. */
export function countingRunner(counter: string): Runner {
  return nodeRunnerAfter(`echo run >> ${sq(counter)}`);
}

export function counterFile(t: any): string {
  return path.join(tmpDir(t, 'tegg-qa-counter-'), 'runs.log');
}

/** The folder holding the stable worktree `wt` of the checkout at `root` (a real path), CONTRACT §3.2.1. */
export function stableBase(root: string): string {
  const hash = createHash('sha256').update(root).digest('hex').slice(0, 12);
  return path.join(fs.realpathSync(os.tmpdir()), `tegg-verify-${hash}`);
}

/** A repo whose branch `feature` has one commit adding `files`. */
export function redRepo(t: any, acRunners: Runner[], files: Files): { repo: string; sha: string } {
  const repo = makeRepo(t, { config: { steps: [], acRunners }, files: { 'src/.keep': '' } });
  t.after(() => fs.rmSync(stableBase(repo), { recursive: true, force: true }));
  git(repo, ['checkout', '-q', '-b', 'feature']);
  writeFiles(repo, files);
  return { repo, sha: commitAll(repo, 'test: acceptance tests (red)') };
}

export function checkRed(repo: string, sha: string, expected: number, what: string): RunResult {
  const r = verify(repo, ['check-red', sha]);
  assertExit(r, expected, what);
  return r;
}

export function push(repo: string, expected: number, what: string, redFirst: 'pass' | 'fail'): RunResult {
  const r = verify(repo, ['push']);
  assertExit(r, expected, what);
  assert.equal(findCheck(lastSummary(repo, 'push'), 'red-first').result, redFirst, `${what}: red-first result\n${describe(r)}`);
  return r;
}

/** `verify push` fails in `red-first`, whose messages name every path of `failing` and none of `red`. */
export function pushBlames(repo: string, failing: string[], red: string[], what: string): void {
  const r = push(repo, 1, what, 'fail');
  const messages = checkMessages(lastSummary(repo, 'push'), 'red-first');
  for (const file of failing) assert.ok(messages.includes(file), `${what}: red-first names ${file}\n${messages}\n${describe(r)}`);
  for (const file of red) assert.ok(!messages.includes(file), `${what}: red-first doesn't name ${file}\n${messages}`);
}

// ---------------------------------------------------------------------------
// A fake runner whose report names the test file in `classname`
// ---------------------------------------------------------------------------

/**
 * `node fake-runner.mjs <mode> <log> <junit> <file>…`: appends its files as one JSON line to `log` and writes a JUnit
 * report with one testcase per `// red <name>`, `// green <name>`, `// skipped <name>` or `// error <name>` (a
 * failure that is no AssertionError) line of each file, `classname` = the file path as given. A mode other than `plain` spoils only the report of a run with several files:
 *   stray: one more testcase whose classname is no file's path; short: every classname is the bare file name, as Playwright writes it;
 *   drop:  no testcase for the last file.
 */
const FAKE_RUNNER = `import fs from 'node:fs';
const [mode, log, junit, ...files] = process.argv.slice(2);
fs.appendFileSync(log, JSON.stringify(files) + '\\n');
const spoil = files.length > 1 ? mode : 'plain';
const cases = [];
const BODY = {
  red: '><failure type="AssertionError" message="Úterý">AssertionError: Úterý</failure></testcase>',
  error: '><failure type="TypeError" message="chybí modul">TypeError: chybí modul</failure></testcase>',
  green: '/>',
  skipped: '><skipped/></testcase>',
};
const add = (file, kind, name) => cases.push('<testcase name="' + name + '" classname="' + file + '"' + BODY[kind]);
files.forEach((file, i) => {
  if (spoil === 'drop' && i === files.length - 1) return;
  const shown = spoil === 'short' ? file.split('/').pop() : file;
  for (const m of fs.readFileSync(file, 'utf8').matchAll(/^\\/\\/ (red|green|error|skipped) (\\S+)$/gm)) add(shown, m[1], m[2]);
});
if (spoil === 'stray') add('elsewhere/other.ac.test.ts', 'red', 'stray');
fs.writeFileSync(junit, '<?xml version="1.0" encoding="utf-8"?><testsuites><testsuite name="s">' + cases.join('') + '</testsuite></testsuites>');
process.exit(cases.length > 0 ? 1 : 0);
`;

export type Mode = 'plain' | 'stray' | 'short' | 'drop';

/** Installs the fake runner outside the repo. `calls()` gives the file list of every run so far. */
export function fakeRunner(t: any, mode: Mode, opts: { dir: string; batch?: boolean }): { runner: Runner; calls: () => string[][] } {
  const out = tmpDir(t, 'tegg-qa-runner-');
  writeFiles(out, { 'fake-runner.mjs': FAKE_RUNNER });
  const log = path.join(out, 'calls.log');
  const runner: Runner = {
    dir: opts.dir,
    match: `^${opts.dir}/.*\\.ac\\.test\\.ts$`,
    run: `node ${sq(path.join(out, 'fake-runner.mjs'))} ${mode} ${sq(log)} {junit} {files}`,
  };
  if (opts.batch !== undefined) runner.batch = opts.batch;
  const calls = () => (fs.existsSync(log) ? fs.readFileSync(log, 'utf8').trim().split('\n').map((l) => JSON.parse(l) as string[]) : []);
  return { runner, calls };
}
