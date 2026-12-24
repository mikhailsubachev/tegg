// D-1330 (tools/qa/CONTRACT.md §3.5): a WebKit run started outside ./verify (a targeted `npx playwright test`) loads
// the machine like a gate, so it waits for the same machine-wide lock. A small run (one to three test files, at most 2
// workers) goes beside a gate, one at a time (D-3587, §3.5.1). Inside a gate the lock is already held and this
// returns at once. Playwright handles its own signals and stops its workers first, so the lock is released on exit.
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { acquireGateLock, acquireSmallRunLock, insideGate } from '../../tools/qa/src/gate-lock.ts';
import { smallRun } from '../../tools/qa/src/small-run.ts';

export default async function globalSetup(config?: { workers: number }): Promise<void> {
  if (insideGate()) return;
  const args = process.argv.slice(process.argv.indexOf('test') + 1);
  const appDir = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
  const checkout = path.dirname(appDir);
  if (config && process.argv.includes('test') && smallRun(args, config.workers, appDir)) {
    await acquireSmallRunLock('app webkit small', checkout);
    return;
  }
  await acquireGateLock('app webkit', checkout, { signals: false, hint: 'a run of one to three test files with --workers 2 goes beside a push gate (D-3587)' });
}
