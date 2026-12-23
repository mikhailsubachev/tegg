// Commit-level checks: privacy (TS-P), fixture trailers (TS-D4), AC test protection (TS-I AC-1),
// red-first (TS-I AC-2). Contract: tools/qa/CONTRACT.md §5–§7.

import { createHash } from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { isAcTestFile, type AcRunner, type Config } from './config.ts';
import { parseJunitDir, type TestCase } from './junit.ts';
import { gatePortBase } from './port.ts';
import { readJson, sharedDir, writeJson } from './shared.ts';
import {
  AC_TEST_CHANGE_TRAILER,
  AC_TEST_UNCHANGED_TRAILER,
  FIXTURE_CHANGE_TRAILER,
  RED_FIRST_EXEMPT_TRAILER,
  commitChanges,
  commitMessage,
  parentsOf,
  exec,
  git,
  gitTry,
  hasTrailer,
  shortSha,
  sq,
  strippedEnv,
  type Change,
} from './proc.ts';

export type CheckResult = { id: string; result: 'pass' | 'fail'; messages: string[] };

function check(id: string, messages: string[]): CheckResult {
  return { id, result: messages.length === 0 ? 'pass' : 'fail', messages };
}

// ---------------------------------------------------------------------------
// Privacy (TS-P AC-1, CONTRACT §6)
// ---------------------------------------------------------------------------

// D-2075: 2 MiB (was 1 MiB), so a design board holding the whole icon set can be committed.
export const MAX_FILE_BYTES = 2_097_152;

function privacyViolations(file: string, size: number): string[] {
  const inFixtures = file.startsWith('tests/fixtures/');
  const out: string[] = [];
  if (file.startsWith('test exports/')) out.push(`${file}: path under test exports/ (real exports are never committed, D-50)`);
  if (/\.zip$/i.test(file) && !inFixtures) out.push(`${file}: .zip file outside tests/fixtures/`);
  if (size > MAX_FILE_BYTES && !inFixtures) out.push(`${file}: larger than 2 MiB (${size} bytes) outside tests/fixtures/`);
  return out;
}

/** Staged files: added, copied, modified (renames show up as additions). */
export function privacyStaged(root: string): CheckResult {
  const names = git(root, ['diff', '--cached', '--name-only', '-z', '--no-renames', '--diff-filter=ACM']).split('\0').filter(Boolean);
  const messages: string[] = [];
  for (const f of names) {
    const size = Number(git(root, ['cat-file', '-s', `:${f}`]).trim());
    messages.push(...privacyViolations(f, size));
  }
  return check('privacy', messages);
}

/** Every file in the tree of `sha`. */
export function privacyTree(root: string, sha: string): CheckResult {
  const out = git(root, ['ls-tree', '-r', '-l', '-z', sha]);
  const messages: string[] = [];
  for (const entry of out.split('\0').filter(Boolean)) {
    const tab = entry.indexOf('\t');
    const [, type, , size] = entry.slice(0, tab).split(/\s+/);
    if (type !== 'blob') continue;
    messages.push(...privacyViolations(entry.slice(tab + 1), Number(size)));
  }
  return check('privacy', messages);
}

// ---------------------------------------------------------------------------
// Fixture trailer (TS-D4 AC-1, CONTRACT §7)
// ---------------------------------------------------------------------------

export function fixtureTrailers(root: string, range: string[]): CheckResult {
  const messages: string[] = [];
  for (const sha of range) {
    const touched = commitChanges(root, sha, true)
      .filter((c) => c.status !== 'A' && c.status !== 'C')
      .filter((c) => (c.oldPath ?? c.path).startsWith('tests/fixtures/'));
    if (touched.length === 0 || hasTrailer(commitMessage(root, sha), FIXTURE_CHANGE_TRAILER)) continue;
    for (const c of touched) messages.push(`${shortSha(sha)} changes ${c.oldPath ?? c.path} without a "Fixture-Change:" trailer`);
  }
  return check('fixtures', messages);
}

// ---------------------------------------------------------------------------
// AC test protection (TS-I AC-1, CONTRACT §4.3, §5.1)
// ---------------------------------------------------------------------------

/** Existing AC test files that a change list modifies, deletes or renames. */
export function protectedChanges(cfg: Config, changes: Change[]): string[] {
  return changes
    .filter((c) => c.status === 'M' || c.status === 'D' || c.status === 'R' || c.status === 'T')
    .map((c) => c.oldPath ?? c.path)
    .filter((p) => isAcTestFile(cfg, p));
}

const BRD_FILE = 'docs/Business Requirements.md';
export const AC_TEST_TRAILER_FORMS = '"AC-Test-Change: <reason>; behaviour-unchanged" or "AC-Test-Change: <reason>; approved-by: owner"';

/**
 * What is wrong with a commit's AC test changes (CONTRACT §4.3): no trailer, or `behaviour-unchanged` on a commit that
 * also changes the BRD. Merges are exempt from the BRD rule, as their clashes can't be split over two commits.
 */
export function acTestChangeProblem(cfg: Config, changes: Change[], message: string, merge: boolean): { kind: 'trailer' | 'brd'; files: string[] } | undefined {
  const files = protectedChanges(cfg, changes);
  if (files.length === 0 || hasTrailer(message, AC_TEST_CHANGE_TRAILER)) return undefined;
  if (!hasTrailer(message, AC_TEST_UNCHANGED_TRAILER)) return { kind: 'trailer', files };
  if (!merge && changes.some((c) => c.path === BRD_FILE || c.oldPath === BRD_FILE)) return { kind: 'brd', files };
  return undefined;
}

export function acTestProtection(root: string, cfg: Config, range: string[]): CheckResult {
  const messages: string[] = [];
  for (const sha of range) {
    const problem = acTestChangeProblem(cfg, commitChanges(root, sha, true), commitMessage(root, sha), parentsOf(root, sha).length > 1);
    if (problem === undefined) continue;
    if (problem.kind === 'brd') messages.push(`${shortSha(sha)} changes ${BRD_FILE} with an AC test under "behaviour-unchanged"; a change of the BRD needs "approved-by: owner" (D-3496)`);
    else for (const f of problem.files) messages.push(`${shortSha(sha)} modifies AC test ${f} without ${AC_TEST_TRAILER_FORMS}`);
  }
  return check('ac-test-protection', messages);
}

/** The branch's AC test changes made without owner approval, one line per commit (TS-I AC-6, CONTRACT §11). */
export function unapprovedTestChanges(root: string, cfg: Config, range: string[]): string[] {
  const lines: string[] = [];
  for (const sha of range) {
    const message = commitMessage(root, sha);
    if (hasTrailer(message, AC_TEST_CHANGE_TRAILER) || !hasTrailer(message, AC_TEST_UNCHANGED_TRAILER)) continue;
    const files = protectedChanges(cfg, commitChanges(root, sha, true));
    if (files.length === 0) continue;
    const reasons = message.split('\n').flatMap((l) => AC_TEST_UNCHANGED_TRAILER.exec(l.trimEnd())?.[1] ?? []);
    lines.push(`- ${shortSha(sha)} ${reasons.join('; ')}: ${files.join(', ')}`);
  }
  return lines;
}

// ---------------------------------------------------------------------------
// Test lint (TS-LINT, CONTRACT §5.3, D-3497)
// ---------------------------------------------------------------------------

const FIXED_WAIT = /\b(sleep|waitForTimeout)\s*\(/;
const FIXED_WAIT_MARKER = /\/\/\s*fixed-wait:\s*\S/;
const ONLY_SKIP = /\.only\s*\(|\.skip\s*\(\s*(['"`]|\))/;
export const EMPTY_TREE = '4b825dc642cb6eb9a060e54bf8d69288fbee4904';

/** Added lines per file of a `git diff -U0` output: new-file line numbers and their text. */
export function addedLines(diff: string): Map<string, Array<{ line: number; text: string }>> {
  const out = new Map<string, Array<{ line: number; text: string }>>();
  let file: string | undefined;
  let oldLeft = 0;
  let newLeft = 0;
  let next = 0;
  for (const l of diff.split('\n')) {
    if (oldLeft > 0 && l.startsWith('-')) { oldLeft--; continue; }
    if (newLeft > 0 && l.startsWith('+')) {
      newLeft--;
      if (file !== undefined) out.get(file)!.push({ line: next, text: l.slice(1) });
      next++;
      continue;
    }
    if (l.startsWith('\\')) continue;
    oldLeft = newLeft = 0;
    if (l.startsWith('+++ ')) {
      // git ends the line with a tab when the path has a space.
      file = l === '+++ /dev/null' ? undefined : l.slice(6).replace(/\t$/, '');
      if (file !== undefined && !out.has(file)) out.set(file, []);
      continue;
    }
    const h = /^@@ -\d+(?:,(\d+))? \+(\d+)(?:,(\d+))? @@/.exec(l);
    if (h) {
      oldLeft = h[1] === undefined ? 1 : Number(h[1]);
      next = Number(h[2]);
      newLeft = h[3] === undefined ? 1 : Number(h[3]);
    }
  }
  return out;
}

/** Problems in the added lines of one diff; `content(file)` gives the file's new text, for the line above. */
function lintDiff(cfg: Config, where: string, diff: string, content: (file: string) => string): string[] {
  const messages: string[] = [];
  for (const [file, lines] of addedLines(diff)) {
    if (!cfg.testLint.some((re) => re.test(file)) || lines.length === 0) continue;
    let text: string[] | undefined;
    for (const { line, text: l } of lines) {
      const t = l.trimStart();
      if (t.startsWith('//') || t.startsWith('/*') || t.startsWith('*')) continue;
      if (ONLY_SKIP.test(l)) messages.push(`${where} ${file}:${line}: .only or an unconditional .skip (TS-I5)`);
      if (!FIXED_WAIT.test(l) && !(l.includes('new Promise') && l.includes('setTimeout('))) continue;
      if (FIXED_WAIT_MARKER.test(l)) continue;
      text ??= content(file).split('\n');
      if (line >= 2 && FIXED_WAIT_MARKER.test(text[line - 2] ?? '')) continue;
      messages.push(`${where} ${file}:${line}: fixed wait; wait for a state, or mark a wait before asserting that nothing happens with "// fixed-wait: <reason>" (test-strategy §8.4)`);
    }
  }
  return messages;
}

export const DIFF = ['-c', 'core.quotepath=false', 'diff', '-U0', '-M', '--no-color', '--no-ext-diff'];

/** Push gate: the lines each non-merge commit of the range adds (CONTRACT §5.3). */
export function testLint(root: string, cfg: Config, range: string[]): CheckResult {
  const messages: string[] = [];
  for (const sha of range) {
    const parents = parentsOf(root, sha);
    if (parents.length > 1) continue;
    const diff = git(root, [...DIFF, parents[0] ?? EMPTY_TREE, sha, '--']);
    messages.push(...lintDiff(cfg, shortSha(sha), diff, (f) => git(root, ['show', `${sha}:${f}`])));
  }
  return check('test-lint', messages);
}

/** Commit gate: the staged lines (CONTRACT §5.3). */
export function testLintStaged(root: string, cfg: Config): CheckResult {
  const diff = git(root, [...DIFF, '--cached', '--']);
  return check('test-lint', lintDiff(cfg, 'staged', diff, (f) => git(root, ['show', `:${f}`])));
}

// ---------------------------------------------------------------------------
// Worktrees (CONTRACT §3.2)
// ---------------------------------------------------------------------------

export type Worktree = { dir: string; remove: () => void };

/**
 * `stable` (tree gates, CONTRACT §3.2.1): the worktree lives at the same path outside the repository every run,
 * so Cargo reuses its incremental artifacts for the checkout's own crates (their metadata hash includes the
 * path). Sources still come from `sha` only: the directory is wiped before `git worktree add` and removed after.
 * If another gate of the same repository holds the stable path, a fresh temporary directory is used instead.
 */
export function createWorktree(root: string, sha: string, opts: { stable?: boolean } = {}): Worktree {
  const lock = opts.stable ? takeStableLock(root) : undefined;
  let dir: string;
  if (lock) {
    dir = path.join(lock.base, 'wt');
    if (fs.existsSync(dir)) gitTry(root, ['worktree', 'remove', '--force', dir], { stripped: true });
    fs.rmSync(dir, { recursive: true, force: true });
    gitTry(root, ['worktree', 'prune'], { stripped: true });
  } else {
    dir = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'tegg-verify-')));
  }
  const release = () => lock?.release();
  try {
    git(root, ['worktree', 'add', '--detach', '--force', dir, sha], { stripped: true });
  } catch (e) {
    fs.rmSync(dir, { recursive: true, force: true });
    release();
    throw e;
  }
  return {
    dir,
    remove: () => {
      gitTry(root, ['worktree', 'remove', '--force', dir], { stripped: true });
      fs.rmSync(dir, { recursive: true, force: true });
      gitTry(root, ['worktree', 'prune'], { stripped: true });
      release();
    },
  };
}

/** The shared Cargo build cache of tree gates and check-red (CONTRACT §3.2.1, D-343, D-3586): machine-local, under .verify/. */
export function cargoCacheDir(root: string): string {
  return path.join(root, '.verify', 'cargo-target');
}

/** The stable worktree's base directory for this repository: outside it, keyed by the checkout root. */
export function stableWorktreeBase(root: string): string {
  const key = createHash('sha256').update(fs.realpathSync(root)).digest('hex').slice(0, 12);
  return path.join(fs.realpathSync(os.tmpdir()), `tegg-verify-${key}`);
}

/** An exclusive lock on the stable worktree path (a pid file; a dead holder's lock is taken over). */
function takeStableLock(root: string): { base: string; release: () => void } | undefined {
  const base = stableWorktreeBase(root);
  fs.mkdirSync(base, { recursive: true });
  const file = path.join(base, 'lock');
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      fs.writeFileSync(file, `${process.pid}\n`, { flag: 'wx' });
      const release = () => {
        fs.rmSync(file, { force: true });
        try {
          fs.rmdirSync(base); // empty once the worktree is gone; the path itself is what stays stable
        } catch {
          // not empty or already gone
        }
      };
      return { base, release };
    } catch {
      const pid = Number(fs.readFileSync(file, 'utf8').trim());
      if (Number.isInteger(pid) && pid > 0 && pidAlive(pid)) return undefined;
      fs.rmSync(file, { force: true });
    }
  }
  return undefined;
}

function pidAlive(pid: number): boolean {
  try {
    process.kill(pid, 0);
    return true;
  } catch (e) {
    return (e as NodeJS.ErrnoException).code === 'EPERM';
  }
}

/**
 * Provides node_modules in the worktree for each dir with a package-lock.json: a symlink to the main
 * checkout's node_modules when the lockfiles are identical, otherwise `npm ci`. Returns problems found.
 */
export function provideNodeModules(root: string, worktree: string, dirs: string[]): string[] {
  const problems: string[] = [];
  for (const dir of new Set(dirs)) {
    const lock = path.join(worktree, dir, 'package-lock.json');
    if (!fs.existsSync(lock)) continue;
    const target = path.join(worktree, dir, 'node_modules');
    if (fs.existsSync(target)) continue;
    const mainLock = path.join(root, dir, 'package-lock.json');
    const mainModules = path.join(root, dir, 'node_modules');
    if (fs.existsSync(mainModules) && fs.existsSync(mainLock) && fs.readFileSync(mainLock).equals(fs.readFileSync(lock))) {
      fs.symlinkSync(mainModules, target, 'dir');
      continue;
    }
    const r = exec('npm', ['ci', '--no-audit', '--no-fund'], { cwd: path.join(worktree, dir), env: strippedEnv() });
    if (r.status !== 0) problems.push(`npm ci failed in ${dir}: ${r.stderr.trim().split('\n').slice(-3).join(' ')}`);
  }
  return problems;
}

// ---------------------------------------------------------------------------
// Red-first (TS-I AC-2, CONTRACT §5.2)
// ---------------------------------------------------------------------------

export type RedResult = { ok: boolean; messages: string[] };

function isAssertionFailure(tc: TestCase): boolean {
  return tc.failure !== undefined && tc.failure.includes('AssertionError');
}

export function addedAcTests(root: string, cfg: Config, sha: string): string[] {
  return commitChanges(root, sha, false)
    .filter((c) => c.status === 'A')
    .map((c) => c.path)
    .filter((p) => isAcTestFile(cfg, p));
}

/**
 * The red-first verdict on one added AC test file's testcases: each must fail with an AssertionError. A skipped
 * testcase counts as red when the same test (name and classname) failed with an AssertionError in another run of the
 * report, e.g. a test a contract runs on one browser project only (D-2471).
 */
export function redCaseProblems(file: string, cases: TestCase[]): string[] {
  const out: string[] = [];
  const passing = cases.filter((c) => c.failure === undefined && !c.skipped);
  const other = cases.filter((c) => c.failure !== undefined && !isAssertionFailure(c));
  const redElsewhere = (c: TestCase) => cases.some((o) => o !== c && o.name === c.name && o.classname === c.classname && isAssertionFailure(o));
  const skipped = cases.filter((c) => c.failure === undefined && c.skipped && !redElsewhere(c));
  if (passing.length > 0) out.push(`${file}: ${passing.length} testcase(s) pass before the implementation, e.g. "${passing[0].name}"`);
  if (skipped.length > 0) out.push(`${file}: ${skipped.length} testcase(s) skipped`);
  if (other.length > 0) out.push(`${file}: ${other.length} testcase(s) fail without an AssertionError (setup error?), e.g. "${other[0].name}"`);
  return out;
}

/** A batch report split by test file, or undefined when a testcase belongs to no file or to several, or a file has no
 *  testcase: then the report can't tell the files apart and each runs alone (CONTRACT §5.2). */
export function casesByFile(files: string[], cases: TestCase[]): Map<string, TestCase[]> | undefined {
  const by = new Map<string, TestCase[]>(files.map((f) => [f, []]));
  for (const c of cases) {
    const owners = c.classname === '' ? [] : files.filter((f) => f === c.classname || f.endsWith(`/${c.classname}`));
    if (owners.length !== 1) return undefined;
    by.get(owners[0])!.push(c);
  }
  return [...by.values()].some((l) => l.length === 0) ? undefined : by;
}

/**
 * Runs the AC test files a commit adds, in the gates' stable worktree path and with their Cargo cache (D-3586): the
 * worktree is made new from the commit, so its sources are the commit's, and Cargo rebuilds what they change.
 */
export function checkRed(root: string, cfg: Config, sha: string): RedResult {
  const files = addedAcTests(root, cfg, sha);
  if (files.length === 0) return { ok: false, messages: [`${shortSha(sha)}: no AC tests added`] };
  const wt = createWorktree(root, sha, { stable: true });
  const messages: string[] = [];
  try {
    messages.push(...provideNodeModules(root, wt.dir, cfg.acRunners.map((r) => r.dir)));
    // D-343: runners under a gate need their own dev-server port, as gate steps do (CONTRACT §3.2.1).
    const env = strippedEnv({ VERIFY_GATE: 'check-red', VERIFY_PORT_BASE: String(gatePortBase(wt.dir)), CARGO_TARGET_DIR: cargoCacheDir(root) });
    const run = (runner: AcRunner, chosen: string[]): TestCase[] => {
      const outDir = fs.mkdtempSync(path.join(os.tmpdir(), 'tegg-red-'));
      try {
        const list = chosen.map((f) => sq(path.relative(runner.dir, f))).join(' ');
        const cmd = runner.run.replaceAll('{files}', list).replaceAll('{junit}', sq(path.join(outDir, 'report.xml')));
        exec('sh', ['-c', cmd], { cwd: path.join(wt.dir, runner.dir), env });
        return parseJunitDir(outDir);
      } finally {
        fs.rmSync(outDir, { recursive: true, force: true });
      }
    };
    const runnerOf = new Map(files.map((f) => [f, cfg.acRunners.find((r) => r.match.test(f))]));
    const batched = new Map<string, TestCase[]>();
    for (const runner of cfg.acRunners.filter((r) => r.batch)) {
      const own = files.filter((f) => runnerOf.get(f) === runner).sort();
      if (own.length < 2) continue;
      for (const [f, cases] of casesByFile(own, run(runner, own)) ?? []) batched.set(f, cases);
    }
    for (const file of files) {
      const runner = runnerOf.get(file);
      if (!runner) {
        messages.push(`${file}: no acRunners entry matches this file`);
        continue;
      }
      const cases = batched.get(file) ?? run(runner, [file]);
      if (cases.length === 0) messages.push(`${file}: no testcases in the report (load or compile error?)`);
      else messages.push(...redCaseProblems(file, cases));
    }
  } finally {
    wt.remove();
  }
  return { ok: messages.length === 0, messages };
}

/** Commits already found red, keyed by full SHA, valued by the acRunners fingerprint (CONTRACT §5.2.1). */
function readRedCache(file: string): Record<string, unknown> {
  const v = readJson(file);
  return v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : {};
}

const checkoutRedCache = (root: string) => path.join(root, '.verify', 'red-first-cache.json');

function redFingerprint(cfg: Config): string {
  const runners = cfg.acRunners.map((r) => ({ dir: r.dir, match: r.match.source, run: r.run, ...(r.batch ? { batch: true } : {}) }));
  return createHash('sha256').update(JSON.stringify({ runners, patterns: cfg.acTestPatterns.map((p) => p.source) })).digest('hex');
}

/** Records a commit whose check-red passed, for every checkout of the repository (CONTRACT §5.2.1, D-3586). */
export function recordRed(root: string, cfg: Config, sha: string): void {
  const shared = sharedDir(root, true);
  for (const file of [checkoutRedCache(root), ...(shared ? [path.join(shared, 'red-first.json')] : [])]) {
    try {
      writeJson(file, { ...readRedCache(file), [sha]: redFingerprint(cfg) });
    } catch {
      // A cache that can't be written only costs time on the next gate.
    }
  }
}

export function redFirst(root: string, cfg: Config, range: string[]): CheckResult {
  const messages: string[] = [];
  const shared = sharedDir(root);
  const caches = [readRedCache(checkoutRedCache(root)), ...(shared ? [readRedCache(path.join(shared, 'red-first.json'))] : [])];
  const fingerprint = redFingerprint(cfg);
  for (const sha of range) {
    if (parentsOf(root, sha).length > 1) continue; // merges are skipped (CONTRACT §5.0)
    if (addedAcTests(root, cfg, sha).length === 0) continue;
    if (hasTrailer(commitMessage(root, sha), RED_FIRST_EXEMPT_TRAILER)) continue;
    const full = git(root, ['rev-parse', sha]).trim();
    if (caches.some((c) => c[full] === fingerprint)) continue;
    const r = checkRed(root, cfg, sha);
    if (!r.ok) messages.push(...r.messages.map((m) => `${shortSha(sha)} (red-first): ${m}`));
    else recordRed(root, cfg, full);
  }
  return check('red-first', messages);
}
