// qa.config.json (tools/qa/CONTRACT.md §2).

import fs from 'node:fs';
import path from 'node:path';
import { UsageError } from './proc.ts';

export const GATES = ['commit', 'push', 'nightly', 'milestone', 'release'] as const;
export type Gate = (typeof GATES)[number];

/** `cargoCache` (default true): tree gates give the step the shared Cargo build cache (CONTRACT §3.2.1, D-343).
 *  `lane` (default `default`): tree gates run lanes concurrently, a lane's steps in order (§3.2.2, D-609).
 *  `inputs`: repository paths the step depends on, for the push gate's step memo (§3.2.3, D-611); undefined = always runs.
 *  `timeout`: seconds after which a tree gate stops the step (§3.2.4, D-1832).
 *  `testFiles`: the step's independent test files, for partial runs (§3.2.5, D-1834). */
export type Step = { id: string; dir: string; run: string; level: Gate; changedOnly: boolean; cargoCache: boolean; lane: string; inputs?: string[]; timeout?: number; testFiles?: RegExp };
export type AcRunner = { dir: string; match: RegExp; run: string };
export type Config = {
  steps: Step[];
  acTestPatterns: RegExp[];
  acRunners: AcRunner[];
  budgets: Partial<Record<Gate, number>>;
  /** Directory prefixes of real-app (L6) test sources for the l6-coverage check (CONTRACT §9.5, D-382). */
  realAppTests: string[];
  /** Test files whose added lines the test-lint check reads (CONTRACT §5.3, D-3497). Empty: not run. */
  testLint: RegExp[];
};

export const DEFAULT_AC_TEST_PATTERNS = ['\\.ac\\.test\\.tsx?$', '(^|/)tests/ac_[^/]+\\.rs$'];
const DEFAULT_BUDGETS: Partial<Record<Gate, number>> = { commit: 60, push: 600, nightly: 5400 };

export function gateRank(g: Gate): number {
  return GATES.indexOf(g);
}

function regex(s: unknown, where: string): RegExp {
  if (typeof s !== 'string') throw new UsageError(`qa.config.json: ${where} must be a string`);
  try {
    return new RegExp(s);
  } catch (e) {
    throw new UsageError(`qa.config.json: ${where} is not a valid regex: ${String(e)}`);
  }
}

export function loadConfig(root: string): Config {
  const file = path.join(root, 'qa.config.json');
  if (!fs.existsSync(file)) throw new UsageError(`verify: ${file} not found`);
  let raw: any;
  try {
    raw = JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch (e) {
    throw new UsageError(`verify: qa.config.json is not valid JSON: ${String(e)}`);
  }
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) throw new UsageError('qa.config.json: must be a JSON object');

  const ids = new Set<string>();
  const steps: Step[] = (raw.steps ?? []).map((s: any, i: number) => {
    if (typeof s?.id !== 'string' || typeof s?.run !== 'string') throw new UsageError(`qa.config.json: steps[${i}] needs "id" and "run"`);
    if (ids.has(s.id)) throw new UsageError(`qa.config.json: duplicate step id "${s.id}"`);
    ids.add(s.id);
    if (!GATES.includes(s.level)) throw new UsageError(`qa.config.json: steps[${i}].level must be one of ${GATES.join(', ')}`);
    if (s.cargoCache !== undefined && typeof s.cargoCache !== 'boolean') throw new UsageError(`qa.config.json: steps[${i}].cargoCache must be true or false`);
    if (s.lane !== undefined && (typeof s.lane !== 'string' || s.lane === '')) throw new UsageError(`qa.config.json: steps[${i}].lane must be a non-empty string`);
    let inputs: string[] | undefined;
    if (s.inputs !== undefined) {
      if (!Array.isArray(s.inputs) || s.inputs.some((p: unknown) => typeof p !== 'string' || p === '')) throw new UsageError(`qa.config.json: steps[${i}].inputs must be an array of non-empty strings`);
      inputs = s.inputs.map((p: string) => p.replace(/\/+$/, ''));
      const bad = inputs!.find((p) => p.startsWith('/') || p.split('/').includes('..'));
      if (bad !== undefined) throw new UsageError(`qa.config.json: steps[${i}].inputs: "${bad}" must be repository-relative without ".."`);
    }
    if (s.timeout !== undefined && (typeof s.timeout !== 'number' || !Number.isFinite(s.timeout) || s.timeout <= 0)) throw new UsageError(`qa.config.json: steps[${i}].timeout must be a positive number of seconds`);
    const testFiles = s.testFiles === undefined ? undefined : regex(s.testFiles, `steps[${i}].testFiles`);
    if (testFiles === undefined && s.run.includes('{files}')) throw new UsageError(`qa.config.json: steps[${i}].run contains {files} but the step has no testFiles`);
    return { id: s.id, dir: s.dir ?? '.', run: s.run, level: s.level, changedOnly: s.changedOnly === true, cargoCache: s.cargoCache !== false, lane: s.lane ?? 'default', inputs, timeout: s.timeout, testFiles };
  });
  const acTestPatterns = (raw.acTestPatterns ?? DEFAULT_AC_TEST_PATTERNS).map((p: unknown, i: number) => regex(p, `acTestPatterns[${i}]`));
  const acRunners: AcRunner[] = (raw.acRunners ?? []).map((r: any, i: number) => {
    if (typeof r?.run !== 'string') throw new UsageError(`qa.config.json: acRunners[${i}] needs "run"`);
    return { dir: r.dir ?? '.', match: regex(r.match, `acRunners[${i}].match`), run: r.run };
  });
  const realAppTests = raw.realAppTests ?? [];
  if (!Array.isArray(realAppTests) || realAppTests.some((p: unknown) => typeof p !== 'string')) throw new UsageError('qa.config.json: realAppTests must be an array of strings');
  if (raw.testLint !== undefined && !Array.isArray(raw.testLint)) throw new UsageError('qa.config.json: testLint must be an array of regular expressions');
  const testLint = (raw.testLint ?? []).map((p: unknown, i: number) => regex(p, `testLint[${i}]`));
  return { steps, acTestPatterns, acRunners, budgets: { ...DEFAULT_BUDGETS, ...(raw.budgets ?? {}) }, realAppTests, testLint };
}

export function isAcTestFile(cfg: Config, repoPath: string): boolean {
  return cfg.acTestPatterns.some((re) => re.test(repoPath));
}
