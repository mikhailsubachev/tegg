// Which WebKit runs are small enough to go beside a gate (D-3587, CONTRACT §3.5.1). An argument this file doesn't
// know makes the run a full one, which waits for the gate lock.

import fs from 'node:fs';
import path from 'node:path';

const MAX_WORKERS = 2;
const MAX_FILES = 3;
const WITH_VALUE = new Set(['--workers', '-j', '--grep', '-g', '--grep-invert', '-G', '--project', '--reporter', '--retries', '--timeout', '--repeat-each', '--max-failures', '--output', '--trace']);
const WITHOUT_VALUE = new Set(['-x', '--quiet', '--forbid-only', '--fully-parallel', '--pass-with-no-tests']);
/** A test file as Playwright's file filter takes it, with an optional `:line` or `:line:column`. */
const TEST_FILE = /^(webkit\/[^/]+\.test\.ts)(?::\d+){0,2}$/;

function isFile(f: string): boolean {
  try {
    return fs.statSync(f).isFile();
  } catch {
    return false;
  }
}

/** `args`: the command line after `playwright test`; `workers`: the number Playwright resolved; `appDir`: the app's folder. */
export function smallRun(args: string[], workers: number, appDir: string): boolean {
  if (!(workers >= 1 && workers <= MAX_WORKERS) || process.env.TEGG_WEBKIT_DEV || process.env.VERIFY_WEBKIT_DEV) return false;
  const files = new Set<string>();
  let projects = 0;
  for (let i = 0; i < args.length; i++) {
    const a = args[i];
    if (/^--project(=|$)/.test(a) && ++projects > 1) return false;
    if (WITHOUT_VALUE.has(a) || /^-j\d+$/.test(a)) continue;
    if (WITH_VALUE.has(a)) {
      if (++i >= args.length) return false;
      // Playwright reads every plain argument after `--project <name>` as one more project name.
      if (a === '--project' && i + 1 < args.length && !args[i + 1].startsWith('-')) return false;
      continue;
    }
    if (a.startsWith('-') && a.includes('=') && WITH_VALUE.has(a.slice(0, a.indexOf('=')))) continue;
    const file = TEST_FILE.exec(a)?.[1];
    if (!file || !isFile(path.join(appDir, file))) return false;
    files.add(file);
  }
  return files.size >= 1 && files.size <= MAX_FILES;
}
