// `./verify` command line (D-60, tools/qa/CONTRACT.md).

import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { loadConfig, type Config, type Gate } from './config.ts';
import { AC_TEST_TRAILER_FORMS, acTestChangeProblem, cargoCacheDir, checkRed, recordRed, unapprovedTestChanges } from './checks.ts';
import { acquireGateLock } from './gate-lock.ts';
import { writeReport } from './coverage.ts';
import { clearFlaky, flakyLines } from './flaky.ts';
import { nightlyWarning, runCommitGate, runTreeGate } from './gates.ts';
import { UsageError, git, gitTry, parseNameStatusZ, repoRoot, treeOf } from './proc.ts';
import { hasPassed, lastPass } from './shared.ts';

const USAGE = `Usage: ./verify <command> [options]

Gates (docs/test-strategy.md §8):
  commit                          G0: privacy check on staged files, commit-level steps
  push [--commit <rev>] [--range <a>..<b>] [--lanes 1] [--all]
                                  G1: checks + steps in a fresh worktree; records .verify/last-pass
                                  (--lanes 1: steps one after another; --all: ignore the step memo
                                  and run every step in full)
  nightly                         G2: push + nightly steps; reports failures in qa/nightly/
  milestone --milestone <MSn>     G3: nightly + milestone steps + milestone AC check
  release                         G4: everything + AC check for all milestones
  merge [--base <rev>]            the pre-merge flow: push gate on HEAD (HEAD must contain the base), review-prep

Tools:
  coverage [--results <dir>]      write qa/coverage/ac-matrix.md
  check-red <commit>              AC tests added by <commit> must fail by assertion (TS-I AC-2)
  counts-only [file]              real-export output must contain counts only (TS-P AC-3)
  review-prep [--base <rev>]      write .verify/review/ for the QA reviewer agent
  flaky [--clear <file>]          list the flaky tests the gates recorded; --clear removes a test file's records
  clean                           delete the gates' Cargo build cache (.verify/cargo-target)
  install                         use .githooks/ as git hooks
  install-nightly [--dry-run]     install the launchd job running the nightly gate
  hook pre-push|commit-msg|claude-pre-tool   called by git / Claude Code hooks

Contract: tools/qa/CONTRACT.md`;

function readStdin(): string {
  try {
    return fs.readFileSync(0, 'utf8');
  } catch {
    return '';
  }
}

function option(args: string[], name: string): string | undefined {
  const i = args.indexOf(name);
  if (i < 0) return undefined;
  const v = args[i + 1];
  if (v === undefined || v.startsWith('--')) throw new UsageError(`verify: ${name} needs a value`);
  return v;
}

/** `--lanes 1` or VERIFY_LANES=1 runs tree-gate steps one after another (CONTRACT §3.2.2); nothing else is valid. */
function lanesOption(args: string[]): 1 | 'all' {
  const v = option(args, '--lanes') ?? process.env.VERIFY_LANES;
  if (v === undefined || v === '') return 'all';
  if (v === '1') return 1;
  throw new UsageError(`verify: --lanes / VERIFY_LANES must be 1, got "${v}"`);
}

function warnings(root: string): void {
  if (gitTry(root, ['config', '--get', 'core.hooksPath']).stdout.trim() !== '.githooks') {
    process.stderr.write('verify: warning: git hooks not installed; run ./verify install\n');
  }
  const w = nightlyWarning(root);
  if (w) process.stderr.write(w + '\n');
}

// ---------------------------------------------------------------------------
// Hooks (CONTRACT §4)
// ---------------------------------------------------------------------------

const ZERO = /^0+$/;

async function hookPrePush(root: string): Promise<number> {
  const cfg = loadConfig(root);
  const lanes = lanesOption([]); // a usage error before waiting for the gate lock
  let failed = false;
  for (const line of readStdin().split('\n')) {
    const parts = line.trim().split(/\s+/);
    if (parts.length < 4) continue;
    const [, localSha, , remoteSha] = parts;
    if (ZERO.test(localSha)) continue;
    if (hasPassed(root, treeOf(root, localSha))) {
      console.log(`verify: ${localSha.slice(0, 10)} already passed ./verify push; skipping`);
      continue;
    }
    await acquireGateLock('hook pre-push', root);
    const s = await runTreeGate(root, cfg, 'push', { commit: localSha, range: ZERO.test(remoteSha) ? undefined : `${remoteSha}..${localSha}`, fromHook: true, lanes });
    if (s.result !== 'pass') failed = true;
  }
  return failed ? 1 : 0;
}

function hookCommitMsg(root: string, file: string | undefined): number {
  if (!file) throw new UsageError('verify hook commit-msg: message file required');
  const cfg = loadConfig(root);
  let changes = parseNameStatusZ(git(root, ['diff', '--cached', '--name-status', '-M', '-z']));
  // A merge commit is judged by its own changes only (CONTRACT §5.0): the files whose staged result also differs
  // from the other parent. What one side brings in unchanged needs no trailer (bug_pr54).
  const mergeHead = path.resolve(root, git(root, ['rev-parse', '--git-path', 'MERGE_HEAD']).trim());
  const merge = fs.existsSync(mergeHead);
  if (merge) {
    const other = new Set(parseNameStatusZ(git(root, ['diff', '--cached', '--name-status', '-M', '-z', 'MERGE_HEAD'])).map((x) => x.path));
    changes = changes.filter((x) => other.has(x.path));
  }
  const problem = acTestChangeProblem(cfg, changes, fs.readFileSync(path.resolve(file), 'utf8'), merge);
  if (problem === undefined) return 0;
  process.stderr.write(
    `verify: this commit modifies, deletes or renames existing AC test file(s):\n${problem.files.map((f) => `    ${f}`).join('\n')}\n` +
      (problem.kind === 'brd'
        ? `It also changes docs/Business Requirements.md, so "behaviour-unchanged" is not enough: commit the BRD separately if the test change doesn't depend on it; otherwise it needs "approved-by: owner" (TS-I AC-5, D-3496).\n`
        : `Add the trailer ${AC_TEST_TRAILER_FORMS}. The owner approves only what changes the BRD or a design (docs/test-strategy.md §6.4, D-3496).\n`),
  );
  return 1;
}

/** Claude Code PreToolUse hook: block git push / gh pr merge until ./verify push passed for HEAD's tree. */
function hookClaudePreTool(): number {
  try {
    const input = JSON.parse(readStdin());
    if (input?.tool_name !== 'Bash') return 0;
    const command = String(input?.tool_input?.command ?? '');
    if (!/\bgit\s+push\b/.test(command) && !/\bgh\s+pr\s+merge\b/.test(command)) return 0;
    const root = repoRoot(typeof input.cwd === 'string' && fs.existsSync(input.cwd) ? input.cwd : process.cwd());
    if (!fs.existsSync(path.join(root, 'qa.config.json'))) return 0;
    const head = gitTry(root, ['rev-parse', 'HEAD^{tree}']);
    if (head.status !== 0) return 0;
    if (hasPassed(root, head.stdout.trim())) return 0;
    process.stderr.write(
      'Blocked: ./verify push has not passed for the current HEAD tree. Run ./verify push first (D-60, TS-HOOKS AC-2); if it fails, fix the problems, commit, and run it again.\n',
    );
    return 2;
  } catch {
    return 0;
  }
}

// ---------------------------------------------------------------------------
// counts-only (TS-P AC-3, CONTRACT §6.1)
// ---------------------------------------------------------------------------

export function isCountsOnly(line: string): boolean {
  const rest = line
    .replace(/"[A-Za-z0-9_-]+"\s*:/g, '')
    .replace(/[A-Za-z][A-Za-z0-9 _-]*:/g, '');
  return /^[0-9\s{}[\],.:%/-]*$/.test(rest);
}

function countsOnly(file: string | undefined): number {
  const text = file ? fs.readFileSync(file, 'utf8') : readStdin();
  const bad: number[] = [];
  text.split('\n').forEach((line, i) => {
    if (line.trim() && !isCountsOnly(line)) bad.push(i + 1);
  });
  if (bad.length === 0) return 0;
  process.stderr.write(`verify counts-only: lines with more than counts (content not shown): ${bad.join(', ')}\n`);
  return 1;
}

// ---------------------------------------------------------------------------
// install-nightly (TS-G2 AC-1, CONTRACT §8.2)
// ---------------------------------------------------------------------------

const LABEL = 'com.tegg.verify-nightly';

function xml(s: string): string {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

function plist(root: string): string {
  const pathVar = [path.dirname(process.execPath), path.join(os.homedir(), '.cargo', 'bin'), '/opt/homebrew/bin', '/usr/local/bin', '/usr/bin', '/bin', '/usr/sbin', '/sbin'].join(':');
  const args = ['/usr/bin/caffeinate', '-i', path.join(root, 'verify'), 'nightly'];
  return `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>Label</key>
  <string>${LABEL}</string>
  <key>ProgramArguments</key>
  <array>
${args.map((a) => `    <string>${xml(a)}</string>`).join('\n')}
  </array>
  <key>WorkingDirectory</key>
  <string>${xml(root)}</string>
  <key>StartCalendarInterval</key>
  <dict>
    <key>Hour</key>
    <integer>2</integer>
    <key>Minute</key>
    <integer>30</integer>
  </dict>
  <key>EnvironmentVariables</key>
  <dict>
    <key>PATH</key>
    <string>${xml(pathVar)}</string>
  </dict>
  <key>StandardOutPath</key>
  <string>${xml(path.join(root, '.verify', 'nightly.out.log'))}</string>
  <key>StandardErrorPath</key>
  <string>${xml(path.join(root, '.verify', 'nightly.err.log'))}</string>
</dict>
</plist>
`;
}

function installNightly(root: string, dryRun: boolean): number {
  const content = plist(root);
  if (dryRun) {
    process.stdout.write(content);
    return 0;
  }
  const file = path.join(os.homedir(), 'Library', 'LaunchAgents', `${LABEL}.plist`);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.mkdirSync(path.join(root, '.verify'), { recursive: true });
  fs.writeFileSync(file, content);
  const domain = `gui/${process.getuid?.() ?? ''}`;
  spawnSync('launchctl', ['bootout', `${domain}/${LABEL}`], { stdio: 'ignore' });
  const r = spawnSync('launchctl', ['bootstrap', domain, file], { encoding: 'utf8' });
  if (r.status !== 0) {
    process.stderr.write(`verify: launchctl bootstrap failed: ${r.stderr}\n`);
    return 1;
  }
  console.log(`verify: installed ${file}; the nightly gate runs at 02:30 (or at the next wake)`);
  return 0;
}

// ---------------------------------------------------------------------------
// review-prep (CONTRACT §11)
// ---------------------------------------------------------------------------

function reviewPrep(root: string, base: string): number {
  const mergeBase = git(root, ['merge-base', 'HEAD', base]).trim();
  const head = git(root, ['rev-parse', 'HEAD']).trim();
  const tree = treeOf(root, 'HEAD');
  const branch = git(root, ['rev-parse', '--abbrev-ref', 'HEAD']).trim();
  const dir = path.join(root, '.verify', 'review');
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, 'diff.patch'), git(root, ['diff', `${mergeBase}..HEAD`]));
  let push = 'missing';
  try {
    const s = JSON.parse(fs.readFileSync(path.join(root, '.verify', 'last-push.json'), 'utf8'));
    push = `${s.result} (tree ${s.tree}, ${s.tree === tree ? 'matches HEAD' : 'does NOT match HEAD'}, ${s.startedAt})`;
  } catch {
    // no push run yet
  }
  const log = git(root, ['log', '--format=%h %s', `${mergeBase}..HEAD`]);
  const range = git(root, ['rev-list', '--reverse', `${mergeBase}..HEAD`]).split('\n').filter(Boolean);
  const testChanges = unapprovedTestChanges(root, loadConfig(root), range);
  fs.writeFileSync(
    path.join(dir, 'context.md'),
    `# Review context\n\n- Branch: ${branch}\n- Base: ${base} (merge-base ${mergeBase})\n- Head: ${head}\n- Head tree: ${tree}\n- Last ./verify push: ${push}\n- Last-pass tree: ${lastPass(root) || 'none'}\n\n## Commits\n\n${log}\n## AC test changes without owner approval\n\n${testChanges.join('\n') || 'None.'}\n`,
  );
  console.log(`verify: wrote ${path.relative(root, dir)}/diff.patch and context.md`);
  return 0;
}

// ---------------------------------------------------------------------------
// merge: the pre-merge flow (CONTRACT §11, D-612)
// ---------------------------------------------------------------------------

async function mergeFlow(root: string, cfg: Config, args: string[]): Promise<number> {
  const lanes = lanesOption(args); // a usage error before anything runs
  const exists = (ref: string) => gitTry(root, ['rev-parse', '--verify', '--quiet', `${ref}^{commit}`]).status === 0;
  if (gitTry(root, ['remote', 'get-url', 'origin']).status === 0) {
    const f = gitTry(root, ['fetch', 'origin']);
    if (f.status !== 0) process.stderr.write(`verify merge: warning: git fetch origin failed: ${f.stderr.trim().split('\n').pop() ?? ''}\n`);
  }
  const base = option(args, '--base') ?? (exists('origin/main') ? 'origin/main' : 'main');
  if (gitTry(root, ['merge-base', '--is-ancestor', base, 'HEAD']).status !== 0) {
    process.stderr.write(`verify merge: HEAD does not contain ${base}; merge ${base} first, then run ./verify merge again\n`);
    return 1;
  }
  await acquireGateLock('merge', root); // after the base check, which needs no wait (CONTRACT §3.5)
  const s = await runTreeGate(root, cfg, 'push', { lanes, all: args.includes('--all') });
  reviewPrep(root, base);
  console.log(s.result === 'pass' ? `verify merge: READY (tree ${s.tree})` : 'verify merge: NOT READY');
  return s.result === 'pass' ? 0 : 1;
}

// ---------------------------------------------------------------------------
// main
// ---------------------------------------------------------------------------

/** The commands that run a gate's steps or test runners: one at a time on this machine (D-1330, CONTRACT §3.5). */
const LOCKED = new Set(['push', 'nightly', 'milestone', 'release', 'merge', 'check-red']);
/** Of those, the ones whose own flow takes the lock after its quick checks. */
const LOCKS_ITSELF = new Set(['merge']);

/** Usage errors of the locked commands, found before they wait for the lock (CONTRACT §3.5). */
function checkUsage(root: string, cmd: string, args: string[]): void {
  if (cmd === 'milestone' && !option(args, '--milestone')) throw new UsageError('verify milestone: --milestone <MSn> is required');
  if (cmd === 'check-red') {
    if (!args[0]) throw new UsageError('verify check-red: <commit> required');
    if (gitTry(root, ['rev-parse', '--verify', '--quiet', `${args[0]}^{commit}`]).status !== 0) throw new UsageError(`verify check-red: unknown commit ${args[0]}`);
  } else {
    lanesOption(args);
    for (const name of ['--commit', '--range', '--base']) option(args, name); // a flag without its value
  }
}

async function main(argv: string[]): Promise<number> {
  const [cmd, ...args] = argv;
  if (cmd === undefined || cmd === 'help' || cmd === '--help' || cmd === '-h') {
    console.log(USAGE);
    return cmd === undefined ? 2 : 0;
  }
  if (cmd === 'hook' && args[0] === 'claude-pre-tool') return hookClaudePreTool();
  if (cmd === 'counts-only') return countsOnly(args[0]);

  const root = repoRoot(process.cwd());
  if (cmd === 'install-nightly') {
    const dry = args.includes('--dry-run');
    if (!dry) warnings(root);
    return installNightly(root, dry);
  }
  warnings(root);
  if (cmd === 'flaky') {
    // CONTRACT §3.6: the list, or `--clear <file>` for a flaky test that was fixed outside its test file.
    if (args.includes('--clear')) {
      const file = option(args, '--clear');
      console.log(`verify flaky: removed ${clearFlaky(root, file!)} record(s) of ${file}`);
      return 0;
    }
    const lines = flakyLines(root);
    console.log(lines.length > 0 ? lines.join('\n') : 'verify flaky: no flaky tests recorded');
    return 0;
  }
  if (cmd === 'install') {
    git(root, ['config', 'core.hooksPath', '.githooks']);
    console.log('verify: git hooks installed (core.hooksPath = .githooks)');
    return 0;
  }

  const cfg = loadConfig(root);
  if (LOCKED.has(cmd)) {
    checkUsage(root, cmd, args);
    if (!LOCKS_ITSELF.has(cmd)) await acquireGateLock(cmd, root);
  }
  switch (cmd) {
    case 'commit':
      return runCommitGate(root, cfg).result === 'pass' ? 0 : 1;
    case 'push':
    case 'nightly':
    case 'release': {
      const s = await runTreeGate(root, cfg, cmd as Gate, { commit: option(args, '--commit'), range: option(args, '--range'), lanes: lanesOption(args), all: args.includes('--all') });
      return s.result === 'pass' ? 0 : 1;
    }
    case 'milestone': {
      return (await runTreeGate(root, cfg, 'milestone', { milestone: option(args, '--milestone')!, lanes: lanesOption(args) })).result === 'pass' ? 0 : 1;
    }
    case 'coverage': {
      const results = option(args, '--results') ?? path.join(root, '.verify', 'last-results');
      console.log(`verify: wrote ${path.relative(root, writeReport(root, path.resolve(results), cfg.realAppTests))}`);
      return 0;
    }
    case 'check-red': {
      const sha = git(root, ['rev-parse', '--verify', '--quiet', `${args[0]}^{commit}`]).trim();
      const r = checkRed(root, cfg, sha);
      if (r.ok) recordRed(root, cfg, sha); // the gate doesn't run them again (D-3586)
      for (const m of r.messages) console.log(`✗ ${m}`);
      console.log(`verify check-red: ${r.ok ? 'PASS (all added AC tests fail by assertion)' : 'FAIL'}`);
      return r.ok ? 0 : 1;
    }
    case 'clean': {
      const dir = cargoCacheDir(root);
      fs.rmSync(dir, { recursive: true, force: true });
      console.log(`verify: removed ${path.relative(root, dir)}`);
      return 0;
    }
    case 'review-prep':
      return reviewPrep(root, option(args, '--base') ?? 'main');
    case 'merge':
      return await mergeFlow(root, cfg, args);
    case 'hook':
      if (args[0] === 'pre-push') return await hookPrePush(root);
      if (args[0] === 'commit-msg') return hookCommitMsg(root, args[1]);
      throw new UsageError(`verify: unknown hook ${args[0] ?? ''}`);
    default:
      throw new UsageError(`verify: unknown command "${cmd}"\n\n${USAGE}`);
  }
}

main(process.argv.slice(2)).then(
  (code) => {
    process.exitCode = code;
  },
  (e) => {
    if (e instanceof UsageError) {
      process.stderr.write(e.message + '\n');
      process.exitCode = 2;
    } else {
      process.stderr.write(`verify: ${e instanceof Error ? e.message : String(e)}\n`);
      process.exitCode = 1;
    }
  },
);
